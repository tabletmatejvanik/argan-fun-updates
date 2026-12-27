#!/usr/bin/env python3
"""
VSArgan Sync Server — zero-dependency Python 3 daemon for:
  - Channel-scoped file list/read/write/promote/delete (dev, beta, stable, backend, sdk)
  - True streaming, resumable chunked uploads up to 1 GiB (1,073,741,824 B)
  - SHA-256 verification and atomic commit
  - Safe backend syntax check + Gunicorn SIGHUP reload (pure /proc lookup, no pgrep needed)

Security invariants:
  - Bearer token required on all /api/vsargan/* endpoints (hmac.compare_digest)
  - Strict path traversal & symlink escape prevention
  - Blocks writes to protected files (*.db, *.sqlite*, mcp_secret.key, .env)
  - Backend channel writes disabled unless --allow-backend is explicitly enabled
  - Strict 1 GiB byte limit enforced on init AND per-chunk accumulated bytes
"""

import argparse
import base64
import hashlib
import hmac
import json
import os
import py_compile
import re
import secrets
import shutil
import signal
import sys
import threading
import time
import urllib.parse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

MAX_UPLOAD_BYTES = 1024 * 1024 * 1024  # 1 GiB = 1,073,741,824 bytes
DEFAULT_CHUNK_BYTES = 8 * 1024 * 1024  # 8 MiB
MAX_CHUNK_BYTES = 64 * 1024 * 1024     # 64 MiB
MAX_JSON_WRITE_BYTES = 16 * 1024 * 1024
UPLOAD_TTL_SECONDS = 24 * 3600
PROTECTED_BASENAMES = {"argan.db", "mcp_secret.key", ".env"}
PROTECTED_SUFFIXES = (".db", ".db-wal", ".db-shm", ".sqlite", ".sqlite3")

STATE_LOCK = threading.Lock()


class VSArganConfig:
    def __init__(self, args):
        self.root = os.path.realpath(args.root)
        self.host = args.host
        self.port = args.port
        self.allow_backend = bool(args.allow_backend)
        self.cors_origin = args.cors_origin
        self.max_upload_bytes = min(MAX_UPLOAD_BYTES, int(args.max_upload_bytes))
        self.tmp_dir = os.path.realpath(os.path.join(self.root, ".vsargan_uploads"))
        self.pid_file = args.gunicorn_pid_file or ""
        self.token = self._load_token(args.token, args.token_file)
        self.channels = {
            "dev": os.path.join(self.root, "frontend", "dev"),
            "beta": os.path.join(self.root, "frontend", "beta"),
            "stable": os.path.join(self.root, "frontend"),
            "backend": os.path.join(self.root, "backend"),
            "sdk": os.path.join(self.root, "sdk"),
        }
        os.makedirs(self.tmp_dir, exist_ok=True)

    @staticmethod
    def _load_token(inline_tok, tok_file):
        env_tok = (os.environ.get("VSARGAN_TOKEN") or "").strip()
        if env_tok:
            return env_tok
        if inline_tok:
            return inline_tok.strip()
        if tok_file and os.path.isfile(tok_file):
            with open(tok_file, "r", encoding="utf-8") as f:
                t = f.read().strip()
            if len(t) >= 24:
                return t
        if tok_file:
            os.makedirs(os.path.dirname(os.path.abspath(tok_file)), exist_ok=True)
            t = "vsargan_" + secrets.token_urlsafe(32)
            with open(tok_file, "w", encoding="utf-8") as f:
                f.write(t + "\n")
            try:
                os.chmod(tok_file, 0o600)
            except OSError:
                pass
            print(f"[VSArgan] Generated token file at {tok_file} (mode 0600)", file=sys.stderr)
            return t
        raise RuntimeError("Missing token: set VSARGAN_TOKEN or pass --token-file.")

    def channel_root(self, channel: str):
        ch = (channel or "").strip().lower()
        if ch not in self.channels:
            return None, None
        return ch, os.path.realpath(self.channels[ch])

    def can_write_channel(self, channel: str) -> bool:
        if channel in ("dev", "beta", "stable"):
            return True
        if channel == "backend":
            return self.allow_backend
        return False

    def safe_resolve(self, channel: str, rel_path: str, for_write: bool = False):
        ch, base = self.channel_root(channel)
        if not base:
            raise ValueError(f"Unknown channel: {channel}")
        if for_write and not self.can_write_channel(ch):
            raise PermissionError(f"Write disabled for channel '{ch}' (pass --allow-backend for backend).")
        raw = str(rel_path or "").replace("\\", "/")
        if "\x00" in raw:
            raise ValueError("Invalid NUL byte in path")
        raw = raw.lstrip("/")
        if not raw and for_write:
            raise ValueError("Empty target path")
        parts = [p for p in raw.split("/") if p not in ("", ".")]
        if any(p == ".." for p in parts):
            raise ValueError("Path traversal forbidden")
        # Prevent stable root from overwriting nested dev/beta/uploads/db unexpectedly
        if ch == "stable" and for_write and parts and parts[0] in ("dev", "beta"):
            raise PermissionError("Refusing to write inside nested dev/beta via stable channel")
        rel_clean = "/".join(parts)
        if for_write and parts:
            bn = parts[-1].lower()
            if bn in PROTECTED_BASENAMES or bn.endswith(PROTECTED_SUFFIXES):
                raise PermissionError(f"Protected file cannot be overwritten: {bn}")
        target = os.path.realpath(os.path.join(base, rel_clean))
        if target != base and not target.startswith(base + os.sep):
            raise ValueError("Resolved path escapes channel root")
        return ch, base, rel_clean, target


def _cleanup_expired_uploads(tmp_dir: str):
    now = time.time()
    try:
        for name in os.listdir(tmp_dir):
            d = os.path.join(tmp_dir, name)
            if not os.path.isdir(d):
                continue
            meta_p = os.path.join(d, "meta.json")
            try:
                mtime = os.path.getmtime(meta_p if os.path.isfile(meta_p) else d)
                if now - mtime > UPLOAD_TTL_SECONDS:
                    shutil.rmtree(d, ignore_errors=True)
            except OSError:
                pass
    except OSError:
        pass


def _find_gunicorn_master_pid(pid_file: str):
    if pid_file and os.path.isfile(pid_file):
        try:
            pid = int(open(pid_file, "r", encoding="utf-8").read().strip())
            if pid > 1:
                return pid
        except (OSError, ValueError):
            pass
    # Pure /proc scan (works even when pgrep is missing!)
    if os.path.isdir("/proc"):
        candidates = []
        for entry in os.listdir("/proc"):
            if not entry.isdigit():
                continue
            pid = int(entry)
            try:
                cmd = open(f"/proc/{pid}/cmdline", "rb").read().decode("utf-8", errors="ignore")
                stat = open(f"/proc/{pid}/stat", "r", encoding="utf-8", errors="ignore").read()
                if "gunicorn" in cmd and "argan" in cmd:
                    ppid = int(stat.split(")")[-1].split()[1])
                    candidates.append((ppid, pid))
            except OSError:
                continue
        if candidates:
            # Master gunicorn has the lowest parent PID (typically 1 or systemd)
            candidates.sort()
            return candidates[0][1]
    return None


def _sha256_file(path: str) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        while True:
            b = f.read(1024 * 1024)
            if not b:
                break
            h.update(b)
    return h.hexdigest()


def make_handler(cfg: VSArganConfig):
    class Handler(BaseHTTPRequestHandler):
        protocol_version = "HTTP/1.1"

        def log_message(self, fmt, *args):
            sys.stderr.write(f"[VSArgan] {self.address_string()} - {fmt % args}\n")

        def _cors(self):
            origin = cfg.cors_origin or ""
            if origin == "*":
                self.send_header("Access-Control-Allow-Origin", "*")
            elif origin:
                req_orig = (self.headers.get("Origin") or "").strip()
                allowed = [o.strip() for o in origin.split(",") if o.strip()]
                if req_orig in allowed:
                    self.send_header("Access-Control-Allow-Origin", req_orig)
            self.send_header("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS")
            self.send_header("Access-Control-Allow-Headers", "Authorization, Content-Type, X-VSArgan-Token, X-Chunk-Sha256")
            self.send_header("Access-Control-Max-Age", "600")

        def _send_json(self, code: int, obj: dict):
            data = json.dumps(obj, ensure_ascii=False).encode("utf-8")
            self.send_response(code)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(data)))
            self.send_header("Cache-Control", "no-store")
            self.send_header("X-Content-Type-Options", "nosniff")
            self._cors()
            self.end_headers()
            self.wfile.write(data)

        def _auth_ok(self) -> bool:
            auth = (self.headers.get("Authorization") or "").strip()
            cand = auth[7:].strip() if auth.lower().startswith("bearer ") else ""
            if not cand:
                cand = (self.headers.get("X-VSArgan-Token") or "").strip()
            if not cand:
                return False
            return hmac.compare_digest(cand, cfg.token)

        def _read_json_body(self, limit: int = MAX_JSON_WRITE_BYTES) -> dict:
            try:
                clen = int(self.headers.get("Content-Length") or "0")
            except ValueError:
                raise ValueError("Invalid Content-Length")
            if clen < 0 or clen > limit:
                raise OverflowError(f"Body exceeds JSON limit ({limit} B); use /api/vsargan/upload/init for large files.")
            raw = self.rfile.read(clen) if clen > 0 else b"{}"
            return json.loads(raw.decode("utf-8"))

        def do_OPTIONS(self):
            self.send_response(204)
            self._cors()
            self.send_header("Content-Length", "0")
            self.end_headers()

        def do_GET(self):
            u = urllib.parse.urlparse(self.path)
            qs = urllib.parse.parse_qs(u.query)
            if u.path == "/healthz":
                return self._send_json(200, {
                    "ok": True,
                    "service": "vsargan-sync",
                    "max_upload_bytes": cfg.max_upload_bytes,
                    "max_upload_gib": round(cfg.max_upload_bytes / (1024 ** 3), 3),
                })

            if not self._auth_ok():
                return self._send_json(401, {"ok": False, "error": "Unauthorized"})

            if u.path == "/api/vsargan/status":
                return self._send_json(200, {
                    "ok": True,
                    "service": "vsargan-sync",
                    "version": "1.0.0",
                    "max_upload_bytes": cfg.max_upload_bytes,
                    "default_chunk_bytes": DEFAULT_CHUNK_BYTES,
                    "allow_backend_write": cfg.allow_backend,
                    "channels": list(cfg.channels.keys()),
                })

            if u.path == "/api/vsargan/list":
                ch = (qs.get("channel") or ["dev"])[0]
                sub = (qs.get("subpath") or [""])[0]
                rec = ((qs.get("recursive") or ["false"])[0]).lower() in ("1", "true", "yes")
                try:
                    ch_clean, base, rel_clean, target = cfg.safe_resolve(ch, sub, for_write=False)
                except (ValueError, PermissionError) as e:
                    return self._send_json(400, {"ok": False, "error": str(e)})
                if not os.path.isdir(target):
                    return self._send_json(404, {"ok": False, "error": f"Directory not found: {rel_clean}"})
                entries = []
                if rec:
                    for dp, dirs, files in os.walk(target):
                        dirs[:] = sorted(d for d in dirs if d not in ("__pycache__", ".git", "node_modules", ".vsargan_uploads"))
                        for fn in sorted(files):
                            fp = os.path.join(dp, fn)
                            rel = os.path.relpath(fp, base).replace("\\", "/")
                            try:
                                st = os.stat(fp)
                                entries.append({"path": rel, "type": "file", "size": st.st_size, "mtime": int(st.st_mtime)})
                            except OSError:
                                pass
                else:
                    for name in sorted(os.listdir(target)):
                        if name == ".vsargan_uploads":
                            continue
                        fp = os.path.join(target, name)
                        rel = os.path.relpath(fp, base).replace("\\", "/")
                        if os.path.isdir(fp):
                            entries.append({"path": rel, "type": "dir"})
                        else:
                            try:
                                st = os.stat(fp)
                                entries.append({"path": rel, "type": "file", "size": st.st_size, "mtime": int(st.st_mtime)})
                            except OSError:
                                pass
                return self._send_json(200, {"ok": True, "channel": ch_clean, "subpath": rel_clean, "count": len(entries), "entries": entries})

            if u.path == "/api/vsargan/read":
                ch = (qs.get("channel") or ["dev"])[0]
                rel = (qs.get("path") or [""])[0]
                enc = (qs.get("encoding") or ["auto"])[0]
                try:
                    ch_clean, _, rel_clean, target = cfg.safe_resolve(ch, rel, for_write=False)
                except (ValueError, PermissionError) as e:
                    return self._send_json(400, {"ok": False, "error": str(e)})
                if not os.path.isfile(target):
                    return self._send_json(404, {"ok": False, "error": f"File not found: {rel_clean}"})
                size = os.path.getsize(target)
                if size > MAX_JSON_WRITE_BYTES:
                    return self._send_json(413, {"ok": False, "error": f"File too large for JSON read ({size} B); use /api/vsargan/download."})
                raw = open(target, "rb").read()
                sha = hashlib.sha256(raw).hexdigest()
                if enc == "base64":
                    return self._send_json(200, {"ok": True, "channel": ch_clean, "path": rel_clean, "size": size, "sha256": sha, "encoding": "base64", "content": base64.b64encode(raw).decode("ascii")})
                try:
                    txt = raw.decode("utf-8")
                    return self._send_json(200, {"ok": True, "channel": ch_clean, "path": rel_clean, "size": size, "sha256": sha, "encoding": "utf-8", "content": txt})
                except UnicodeDecodeError:
                    return self._send_json(200, {"ok": True, "channel": ch_clean, "path": rel_clean, "size": size, "sha256": sha, "encoding": "base64", "content": base64.b64encode(raw).decode("ascii")})

            if u.path == "/api/vsargan/download":
                ch = (qs.get("channel") or ["dev"])[0]
                rel = (qs.get("path") or [""])[0]
                try:
                    _, _, rel_clean, target = cfg.safe_resolve(ch, rel, for_write=False)
                except (ValueError, PermissionError) as e:
                    return self._send_json(400, {"ok": False, "error": str(e)})
                if not os.path.isfile(target):
                    return self._send_json(404, {"ok": False, "error": "File not found"})
                size = os.path.getsize(target)
                self.send_response(200)
                self.send_header("Content-Type", "application/octet-stream")
                self.send_header("Content-Length", str(size))
                self.send_header("Content-Disposition", f'attachment; filename="{os.path.basename(rel_clean)}"')
                self._cors()
                self.end_headers()
                with open(target, "rb") as f:
                    shutil.copyfileobj(f, self.wfile, length=1024 * 1024)
                return

            m_stat = re.fullmatch(r"/api/vsargan/upload/([a-f0-9]{16,48})/status", u.path)
            if m_stat:
                uid = m_stat.group(1)
                udir = os.path.join(cfg.tmp_dir, uid)
                meta_p = os.path.join(udir, "meta.json")
                if not os.path.isfile(meta_p):
                    return self._send_json(404, {"ok": False, "error": "Upload session not found"})
                meta = json.load(open(meta_p, "r", encoding="utf-8"))
                got = sorted(int(n[5:]) for n in os.listdir(udir) if re.fullmatch(r"part_\d+", n))
                return self._send_json(200, {"ok": True, "upload_id": uid, "received_chunks": got, "meta": meta})

            return self._send_json(404, {"ok": False, "error": "Not found"})

        def do_POST(self):
            u = urllib.parse.urlparse(self.path)
            if not self._auth_ok():
                return self._send_json(401, {"ok": False, "error": "Unauthorized"})

            if u.path == "/api/vsargan/write":
                try:
                    data = self._read_json_body()
                    ch = data.get("channel") or "dev"
                    rel = data.get("path") or ""
                    enc = (data.get("encoding") or "utf-8").lower()
                    content = data.get("content") or ""
                    ch_clean, _, rel_clean, target = cfg.safe_resolve(ch, rel, for_write=True)
                    raw = base64.b64decode(content) if enc == "base64" else str(content).encode("utf-8")
                    if len(raw) > cfg.max_upload_bytes:
                        return self._send_json(413, {"ok": False, "error": "Exceeds max upload limit"})
                    if ch_clean == "backend" and rel_clean.endswith(".py"):
                        compile(raw.decode("utf-8"), rel_clean, "exec")
                    os.makedirs(os.path.dirname(target), exist_ok=True)
                    tmp_target = target + f".vsargan_tmp_{secrets.token_hex(4)}"
                    with open(tmp_target, "wb") as f:
                        f.write(raw)
                    os.replace(tmp_target, target)
                    return self._send_json(200, {
                        "ok": True, "channel": ch_clean, "path": rel_clean,
                        "bytes": len(raw), "sha256": hashlib.sha256(raw).hexdigest(),
                    })
                except OverflowError as e:
                    return self._send_json(413, {"ok": False, "error": str(e)})
                except PermissionError as e:
                    return self._send_json(403, {"ok": False, "error": str(e)})
                except Exception as e:
                    return self._send_json(400, {"ok": False, "error": str(e)})

            if u.path == "/api/vsargan/upload/init":
                _cleanup_expired_uploads(cfg.tmp_dir)
                try:
                    data = self._read_json_body(limit=65536)
                    ch = data.get("channel") or "dev"
                    rel = data.get("path") or ""
                    size = int(data.get("size"))
                    sha256 = str(data.get("sha256") or "").strip().lower()
                    chunk_size = int(data.get("chunk_size") or DEFAULT_CHUNK_BYTES)
                    if size < 0:
                        return self._send_json(400, {"ok": False, "error": "Invalid negative size"})
                    if size > cfg.max_upload_bytes:
                        return self._send_json(413, {
                            "ok": False,
                            "error": f"File size {size} B exceeds max upload limit of {cfg.max_upload_bytes} B (1 GiB).",
                            "max_upload_bytes": cfg.max_upload_bytes,
                        })
                    chunk_size = max(65536, min(MAX_CHUNK_BYTES, chunk_size))
                    ch_clean, _, rel_clean, _ = cfg.safe_resolve(ch, rel, for_write=True)
                    if sha256 and not re.fullmatch(r"[a-f0-9]{64}", sha256):
                        return self._send_json(400, {"ok": False, "error": "Invalid sha256 hex digest"})
                    # Deterministic resumable upload ID when sha256 is supplied
                    if sha256:
                        uid = hashlib.sha256(f"{ch_clean}:{rel_clean}:{size}:{sha256}".encode()).hexdigest()[:24]
                    else:
                        uid = secrets.token_hex(12)
                    udir = os.path.join(cfg.tmp_dir, uid)
                    with STATE_LOCK:
                        os.makedirs(udir, exist_ok=True)
                        meta_p = os.path.join(udir, "meta.json")
                        meta = {
                            "upload_id": uid,
                            "channel": ch_clean,
                            "path": rel_clean,
                            "size": size,
                            "sha256": sha256,
                            "chunk_size": chunk_size,
                            "total_chunks": max(1, (size + chunk_size - 1) // chunk_size) if size > 0 else 1,
                            "created_at": time.time(),
                        }
                        if not os.path.isfile(meta_p):
                            with open(meta_p, "w", encoding="utf-8") as mf:
                                json.dump(meta, mf)
                        else:
                            meta = json.load(open(meta_p, "r", encoding="utf-8"))
                        got = sorted(int(n[5:]) for n in os.listdir(udir) if re.fullmatch(r"part_\d+", n))
                    return self._send_json(200, {
                        "ok": True,
                        "upload_id": uid,
                        "chunk_size": meta["chunk_size"],
                        "total_chunks": meta["total_chunks"],
                        "received_chunks": got,
                        "max_upload_bytes": cfg.max_upload_bytes,
                    })
                except PermissionError as e:
                    return self._send_json(403, {"ok": False, "error": str(e)})
                except Exception as e:
                    return self._send_json(400, {"ok": False, "error": str(e)})

            m_comp = re.fullmatch(r"/api/vsargan/upload/([a-f0-9]{16,48})/complete", u.path)
            if m_comp:
                uid = m_comp.group(1)
                udir = os.path.join(cfg.tmp_dir, uid)
                meta_p = os.path.join(udir, "meta.json")
                if not os.path.isfile(meta_p):
                    return self._send_json(404, {"ok": False, "error": "Upload session not found"})
                try:
                    body = self._read_json_body(limit=65536)
                    meta = json.load(open(meta_p, "r", encoding="utf-8"))
                    ch_clean, _, rel_clean, target = cfg.safe_resolve(meta["channel"], meta["path"], for_write=True)
                    expected_size = int(meta["size"])
                    expected_sha = (body.get("sha256") or meta.get("sha256") or "").strip().lower()
                    total_chunks = int(meta["total_chunks"])

                    os.makedirs(os.path.dirname(target), exist_ok=True)
                    assembled = target + f".vsargan_asm_{uid}"
                    actual_size = 0
                    h = hashlib.sha256()
                    try:
                        with open(assembled, "wb") as out_f:
                            for idx in range(total_chunks):
                                cp = os.path.join(udir, f"part_{idx:05d}")
                                if not os.path.isfile(cp):
                                    raise FileNotFoundError(f"Missing chunk {idx}")
                                with open(cp, "rb") as rf:
                                    while True:
                                        blk = rf.read(1024 * 1024)
                                        if not blk:
                                            break
                                        actual_size += len(blk)
                                        if actual_size > cfg.max_upload_bytes or actual_size > expected_size:
                                            raise OverflowError("Assembled size exceeds declared/1 GiB limit")
                                        h.update(blk)
                                        out_f.write(blk)
                        if actual_size != expected_size:
                            raise ValueError(f"Size mismatch: got {actual_size}, expected {expected_size}")
                        actual_sha = h.hexdigest()
                        if expected_sha and not hmac.compare_digest(actual_sha, expected_sha):
                            raise ValueError(f"SHA-256 mismatch: got {actual_sha}, expected {expected_sha}")
                        if ch_clean == "backend" and rel_clean.endswith(".py"):
                            py_compile.compile(assembled, doraise=True)
                        os.replace(assembled, target)
                    except Exception:
                        if os.path.exists(assembled):
                            os.remove(assembled)
                        raise
                    finally:
                        shutil.rmtree(udir, ignore_errors=True)

                    return self._send_json(200, {
                        "ok": True,
                        "channel": ch_clean,
                        "path": rel_clean,
                        "bytes": actual_size,
                        "sha256": actual_sha,
                    })
                except OverflowError as e:
                    return self._send_json(413, {"ok": False, "error": str(e)})
                except PermissionError as e:
                    return self._send_json(403, {"ok": False, "error": str(e)})
                except Exception as e:
                    return self._send_json(400, {"ok": False, "error": str(e)})

            if u.path == "/api/vsargan/promote":
                try:
                    data = self._read_json_body(limit=65536)
                    from_ch = data.get("from_channel") or "dev"
                    to_ch = data.get("to_channel") or "beta"
                    rel = data.get("path") or ""
                    if to_ch not in ("dev", "beta", "stable"):
                        return self._send_json(403, {"ok": False, "error": f"Cannot promote into '{to_ch}'"})
                    _, _, rel_clean, src = cfg.safe_resolve(from_ch, rel, for_write=False)
                    _, _, _, dst = cfg.safe_resolve(to_ch, rel, for_write=True)
                    if not os.path.exists(src):
                        return self._send_json(404, {"ok": False, "error": f"Source not found: {from_ch}/{rel_clean}"})
                    if os.path.isdir(src):
                        shutil.copytree(src, dst, dirs_exist_ok=True)
                        return self._send_json(200, {"ok": True, "type": "dir", "from": from_ch, "to": to_ch, "path": rel_clean})
                    os.makedirs(os.path.dirname(dst), exist_ok=True)
                    shutil.copy2(src, dst)
                    return self._send_json(200, {"ok": True, "type": "file", "from": from_ch, "to": to_ch, "path": rel_clean, "bytes": os.path.getsize(dst)})
                except PermissionError as e:
                    return self._send_json(403, {"ok": False, "error": str(e)})
                except Exception as e:
                    return self._send_json(400, {"ok": False, "error": str(e)})

            if u.path == "/api/vsargan/reload":
                app_py = os.path.join(cfg.channels["backend"], "app.py")
                if os.path.isfile(app_py):
                    try:
                        py_compile.compile(app_py, doraise=True)
                    except py_compile.PyCompileError as e:
                        return self._send_json(400, {"ok": False, "error": f"Syntax error in backend/app.py: {e}"})
                pid = _find_gunicorn_master_pid(cfg.pid_file)
                if not pid:
                    return self._send_json(200, {"ok": True, "syntax_ok": True, "reloaded": False, "note": "Gunicorn PID not found; syntax check passed."})
                try:
                    os.kill(pid, signal.SIGHUP)
                    return self._send_json(200, {"ok": True, "syntax_ok": True, "reloaded": True, "gunicorn_pid": pid})
                except OSError as e:
                    return self._send_json(500, {"ok": False, "error": f"Failed to send SIGHUP to {pid}: {e}"})

            return self._send_json(404, {"ok": False, "error": "Not found"})

        def do_PUT(self):
            u = urllib.parse.urlparse(self.path)
            if not self._auth_ok():
                return self._send_json(401, {"ok": False, "error": "Unauthorized"})

            m = re.fullmatch(r"/api/vsargan/upload/([a-f0-9]{16,48})/chunk/(\d+)", u.path)
            if not m:
                return self._send_json(404, {"ok": False, "error": "Not found"})
            uid, idx_str = m.group(1), m.group(2)
            idx = int(idx_str)
            udir = os.path.join(cfg.tmp_dir, uid)
            meta_p = os.path.join(udir, "meta.json")
            if not os.path.isfile(meta_p):
                return self._send_json(404, {"ok": False, "error": "Upload session not found"})

            meta = json.load(open(meta_p, "r", encoding="utf-8"))
            if idx < 0 or idx >= int(meta["total_chunks"]):
                return self._send_json(400, {"ok": False, "error": "Chunk index out of range"})

            try:
                clen = int(self.headers.get("Content-Length") or "0")
            except ValueError:
                return self._send_json(400, {"ok": False, "error": "Invalid Content-Length"})
            if clen < 0 or clen > MAX_CHUNK_BYTES or clen > int(meta["chunk_size"]):
                return self._send_json(413, {"ok": False, "error": f"Chunk exceeds allowed chunk size ({meta['chunk_size']} B)"})

            # Enforce total byte cap across all chunks (prevents lying clients from exceeding 1 GiB)
            with STATE_LOCK:
                existing_bytes = 0
                for n in os.listdir(udir):
                    if re.fullmatch(r"part_\d+", n) and n != f"part_{idx:05d}":
                        existing_bytes += os.path.getsize(os.path.join(udir, n))
                if existing_bytes + clen > cfg.max_upload_bytes or existing_bytes + clen > int(meta["size"]):
                    return self._send_json(413, {"ok": False, "error": "Total uploaded bytes would exceed declared/1 GiB limit"})

            tmp_cp = os.path.join(udir, f"tmp_{idx:05d}_{secrets.token_hex(3)}")
            cp = os.path.join(udir, f"part_{idx:05d}")
            h = hashlib.sha256()
            remaining = clen
            written = 0
            try:
                with open(tmp_cp, "wb") as f:
                    while remaining > 0:
                        blk = self.rfile.read(min(1024 * 1024, remaining))
                        if not blk:
                            break
                        h.update(blk)
                        f.write(blk)
                        written += len(blk)
                        remaining -= len(blk)
                if written != clen:
                    raise ValueError(f"Incomplete chunk body: got {written}/{clen} B")
                expected_chunk_sha = (self.headers.get("X-Chunk-Sha256") or "").strip().lower()
                actual_chunk_sha = h.hexdigest()
                if expected_chunk_sha and not hmac.compare_digest(actual_chunk_sha, expected_chunk_sha):
                    raise ValueError("Chunk SHA-256 mismatch")
                os.replace(tmp_cp, cp)
            except Exception as e:
                if os.path.exists(tmp_cp):
                    os.remove(tmp_cp)
                return self._send_json(400, {"ok": False, "error": str(e)})

            return self._send_json(200, {"ok": True, "upload_id": uid, "chunk": idx, "bytes": written, "sha256": actual_chunk_sha})

        def do_DELETE(self):
            u = urllib.parse.urlparse(self.path)
            qs = urllib.parse.parse_qs(u.query)
            if not self._auth_ok():
                return self._send_json(401, {"ok": False, "error": "Unauthorized"})
            if u.path == "/api/vsargan/file":
                ch = (qs.get("channel") or ["dev"])[0]
                rel = (qs.get("path") or [""])[0]
                try:
                    ch_clean, _, rel_clean, target = cfg.safe_resolve(ch, rel, for_write=True)
                except PermissionError as e:
                    return self._send_json(403, {"ok": False, "error": str(e)})
                except ValueError as e:
                    return self._send_json(400, {"ok": False, "error": str(e)})
                if not os.path.isfile(target):
                    return self._send_json(404, {"ok": False, "error": "File not found"})
                os.remove(target)
                return self._send_json(200, {"ok": True, "deleted": f"{ch_clean}/{rel_clean}"})
            return self._send_json(404, {"ok": False, "error": "Not found"})

    return Handler


def main():
    p = argparse.ArgumentParser(description="VSArgan Sync Server (1 GiB resumable chunked uploads)")
    p.add_argument("--root", default="/projekty/argan", help="Argan root containing frontend/, backend/, sdk/")
    p.add_argument("--host", default="127.0.0.1")
    p.add_argument("--port", type=int, default=8787)
    p.add_argument("--token", default="", help="Bearer token (prefer VSARGAN_TOKEN env or --token-file)")
    p.add_argument("--token-file", default="/projekty/argan/backend/vsargan_sync.key")
    p.add_argument("--max-upload-bytes", type=int, default=MAX_UPLOAD_BYTES)
    p.add_argument("--allow-backend", action="store_true", help="Allow writes to backend/ (syntax-checked .py)")
    p.add_argument("--cors-origin", default="https://argan.fun")
    p.add_argument("--gunicorn-pid-file", default="")
    args = p.parse_args()

    cfg = VSArganConfig(args)
    httpd = ThreadingHTTPServer((cfg.host, cfg.port), make_handler(cfg))
    print(f"[VSArgan] Listening on http://{cfg.host}:{cfg.port} root={cfg.root} max_upload={cfg.max_upload_bytes}B (1 GiB) allow_backend={cfg.allow_backend}", flush=True)
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\n[VSArgan] Shutting down...", flush=True)
        httpd.server_close()


if __name__ == "__main__":
    main()
