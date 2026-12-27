#!/usr/bin/env python3
"""
VSArgan AI CLI — zero-dependency Python 3 client & stdio MCP bridge for argan.fun.

Supports dual transport:
  1) VSArgan Sync Server (sync_url)  -> full 1 GiB resumable chunked uploads, binary streaming,
                                        dev/beta/stable/backend/sdk access, pure /proc reload
  2) Argan Remote MCP (mcp_url)      -> works immediately against https://argan.fun/api/mcp
                                        for dev/beta/stable channels (no backend write)

AI-first features:
  - --json flag on every command (machine-readable JSON + deterministic exit codes)
  - vsargan ai-schema          -> compact JSON schema of all commands
  - vsargan mcp-stdio          -> stdio MCP JSON-RPC 2.0 server for AI clients
  - vsargan upload             -> resumable streaming uploader capped strictly at 1 GiB
  - vsargan sync [--watch]     -> ignore-aware SHA-256 directory sync
  - vsargan ide                -> launches customized VSArgan VSCodium profile
"""

import argparse
import base64
import difflib
import fnmatch
import hashlib
import json
import os
import subprocess
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

MAX_UPLOAD_BYTES = 1024 * 1024 * 1024  # 1 GiB = 1,073,741,824 B
DEFAULT_CHUNK_BYTES = 8 * 1024 * 1024  # 8 MiB
AUTO_CHUNK_THRESHOLD = 4 * 1024 * 1024
CONFIG_PATH = os.path.expanduser("~/.config/vsargan/config.json")
PROJECT_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
CHANNELS = ("dev", "beta", "stable", "backend", "sdk")

EXIT_OK = 0
EXIT_ERR = 1
EXIT_USAGE = 2
EXIT_AUTH = 3
EXIT_LIMIT = 4


class VSArganError(Exception):
    def __init__(self, msg: str, exit_code: int = EXIT_ERR):
        super().__init__(msg)
        self.exit_code = exit_code


def load_config() -> dict:
    cfg = {
        "sync_url": "",
        "sync_token": "",
        "mcp_url": "https://argan.fun/api/mcp",
        "mcp_token": "",
        "default_channel": "dev",
        "chunk_mb": 8,
        "max_upload_bytes": MAX_UPLOAD_BYTES,
    }
    if os.path.isfile(CONFIG_PATH):
        try:
            with open(CONFIG_PATH, "r", encoding="utf-8") as f:
                disk = json.load(f)
            if isinstance(disk, dict):
                cfg.update(disk)
        except (OSError, json.JSONDecodeError):
            pass
    # Env overrides
    if os.environ.get("VSARGAN_SYNC_URL"):
        cfg["sync_url"] = os.environ["VSARGAN_SYNC_URL"]
    if os.environ.get("VSARGAN_TOKEN"):
        cfg["sync_token"] = os.environ["VSARGAN_TOKEN"]
    if os.environ.get("VSARGAN_MCP_URL"):
        cfg["mcp_url"] = os.environ["VSARGAN_MCP_URL"]
    if os.environ.get("ARGAN_MCP_TOKEN"):
        cfg["mcp_token"] = os.environ["ARGAN_MCP_TOKEN"]
    cfg["sync_url"] = str(cfg.get("sync_url") or "").rstrip("/")
    cfg["mcp_url"] = str(cfg.get("mcp_url") or "https://argan.fun/api/mcp").rstrip("/")
    cfg["max_upload_bytes"] = min(MAX_UPLOAD_BYTES, int(cfg.get("max_upload_bytes") or MAX_UPLOAD_BYTES))
    return cfg


def save_config(cfg: dict):
    os.makedirs(os.path.dirname(CONFIG_PATH), exist_ok=True)
    with open(CONFIG_PATH, "w", encoding="utf-8") as f:
        json.dump(cfg, f, ensure_ascii=False, indent=2)
    try:
        os.chmod(CONFIG_PATH, 0o600)
    except OSError:
        pass


def _open_url(req: urllib.request.Request, timeout: int):
    host = (urllib.parse.urlparse(req.full_url).hostname or "").lower()
    if host in ("127.0.0.1", "localhost", "::1"):
        opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
        return opener.open(req, timeout=timeout)
    return urllib.request.urlopen(req, timeout=timeout)


def _parse_json_or_sse(raw: str) -> dict:
    raw = (raw or "").strip()
    if not raw:
        return {}
    try:
        return json.loads(raw)
    except json.JSONDecodeError:
        for line in raw.splitlines():
            if line.startswith("data:"):
                part = line[5:].strip()
                if part and part != "[DONE]":
                    try:
                        return json.loads(part)
                    except json.JSONDecodeError:
                        pass
        raise


def _http_json(url: str, method: str = "GET", headers: dict = None, body: dict = None, timeout: int = 60) -> dict:
    hdrs = {
        "Accept": "application/json, text/event-stream",
        "User-Agent": "VSArgan/1.0 (+https://argan.fun)",
    }
    data = None
    if body is not None:
        data = json.dumps(body).encode("utf-8")
        hdrs["Content-Type"] = "application/json"
    if headers:
        hdrs.update(headers)
    req = urllib.request.Request(url, data=data, headers=hdrs, method=method)
    try:
        with _open_url(req, timeout=timeout) as resp:
            raw = resp.read().decode("utf-8", errors="replace")
            return _parse_json_or_sse(raw)
    except urllib.error.HTTPError as e:
        raw = e.read().decode("utf-8", errors="replace")
        try:
            err_obj = json.loads(raw)
            msg = err_obj.get("error") or err_obj.get("message") or raw
            if isinstance(msg, dict):
                msg = msg.get("message") or json.dumps(msg)
        except json.JSONDecodeError:
            msg = raw[:300]
        if e.code == 403 and "1010" in raw:
            msg += " (Cloudflare 1010 blocked UA — check User-Agent)"
        elif e.code == 502:
            msg += " (Sync server offline; use --mode mcp or start vsargan_sync_server.py)"
        code = EXIT_LIMIT if e.code == 413 else (EXIT_AUTH if e.code == 401 else EXIT_ERR)
        raise VSArganError(f"HTTP {e.code}: {msg}", exit_code=code)
    except urllib.error.URLError as e:
        raise VSArganError(f"Connection failed ({url}): {e.reason}")


def _http_put_bytes(url: str, data: bytes, headers: dict = None, timeout: int = 120) -> dict:
    hdrs = {
        "Content-Type": "application/octet-stream",
        "Content-Length": str(len(data)),
        "User-Agent": "VSArgan/1.0 (+https://argan.fun)",
    }
    if headers:
        hdrs.update(headers)
    req = urllib.request.Request(url, data=data, headers=hdrs, method="PUT")
    try:
        with _open_url(req, timeout=timeout) as resp:
            raw = resp.read().decode("utf-8", errors="replace")
            return _parse_json_or_sse(raw)
    except urllib.error.HTTPError as e:
        raw = e.read().decode("utf-8", errors="replace")
        try:
            msg = json.loads(raw).get("error") or raw
        except json.JSONDecodeError:
            msg = raw[:300]
        code = EXIT_LIMIT if e.code == 413 else (EXIT_AUTH if e.code == 401 else EXIT_ERR)
        raise VSArganError(f"HTTP {e.code}: {msg}", exit_code=code)


def _sha256_file(path: str) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        while True:
            b = f.read(1024 * 1024)
            if not b:
                break
            h.update(b)
    return h.hexdigest()


class VSArganClient:
    def __init__(self, cfg: dict = None, mode: str = "auto"):
        self.cfg = cfg or load_config()
        if mode == "sync":
            self.use_sync = True
        elif mode == "mcp":
            self.use_sync = False
        else:
            self.use_sync = bool(self.cfg.get("sync_url"))

    def _sync_headers(self) -> dict:
        tok = (self.cfg.get("sync_token") or "").strip()
        if not tok:
            raise VSArganError("Missing VSArgan sync token. Run: vsargan config init --sync-url ... --token ...", EXIT_AUTH)
        return {"Authorization": f"Bearer {tok}"}

    def _mcp_call(self, tool_name: str, args: dict) -> dict:
        tok = (self.cfg.get("mcp_token") or self.cfg.get("sync_token") or "").strip()
        if not tok:
            raise VSArganError("Missing Argan MCP token. Run: vsargan config init --mcp-token ...", EXIT_AUTH)
        payload = {"jsonrpc": "2.0", "id": int(time.time() * 1000), "method": "tools/call", "params": {"name": tool_name, "arguments": args}}
        hdrs = {"Authorization": f"Bearer {tok}", "X-Argan-MCP-Token": tok}
        res = _http_json(self.cfg["mcp_url"], "POST", hdrs, payload)
        if "error" in res:
            raise VSArganError(res["error"].get("message", str(res["error"])))
        result = res.get("result", {})
        content = result.get("content", [])
        if result.get("isError"):
            msg = content[0].get("text") if content else str(result)
            raise VSArganError(msg)
        if content and content[0].get("text"):
            try:
                return json.loads(content[0]["text"])
            except json.JSONDecodeError:
                return {"text": content[0]["text"]}
        return result

    def status(self) -> dict:
        if self.use_sync:
            s = _http_json(f"{self.cfg['sync_url']}/api/vsargan/status", "GET", self._sync_headers())
            s["transport"] = "sync"
            s["endpoint"] = self.cfg["sync_url"]
            return s
        ch = self.cfg.get("default_channel", "dev")
        probe = self._mcp_call("argan_list_files", {"channel": ch, "subpath": "", "recursive": False})
        return {
            "ok": True,
            "transport": "mcp",
            "endpoint": self.cfg["mcp_url"],
            "default_channel": ch,
            "root_entries": probe.get("count", len(probe.get("entries") or [])),
            "max_upload_bytes": self.cfg["max_upload_bytes"],
            "note": "Argan Remote MCP connected (1 GiB chunked uploads require VSArgan Sync Server).",
        }

    def list_files(self, channel: str, subpath: str = "", recursive: bool = False) -> dict:
        if self.use_sync:
            qs = urllib.parse.urlencode({"channel": channel, "subpath": subpath, "recursive": str(recursive).lower()})
            return _http_json(f"{self.cfg['sync_url']}/api/vsargan/list?{qs}", "GET", self._sync_headers())
        return self._mcp_call("argan_list_files", {"channel": channel, "subpath": subpath, "recursive": recursive})

    def read_file(self, channel: str, rel_path: str, encoding: str = "auto") -> dict:
        if self.use_sync:
            qs = urllib.parse.urlencode({"channel": channel, "path": rel_path, "encoding": encoding})
            return _http_json(f"{self.cfg['sync_url']}/api/vsargan/read?{qs}", "GET", self._sync_headers())
        args = {"channel": channel, "rel_path": rel_path}
        if encoding in ("utf-8", "base64"):
            args["encoding"] = encoding
        return self._mcp_call("argan_read_file", args)

    def push_file(self, channel: str, local_path: str, remote_path: str, chunk_mb: int = None, progress_cb=None) -> dict:
        if not os.path.isfile(local_path):
            raise VSArganError(f"Local file not found: {local_path}", EXIT_USAGE)
        size = os.path.getsize(local_path)
        max_b = self.cfg["max_upload_bytes"]
        if size > max_b:
            raise VSArganError(f"File size {size} B exceeds 1 GiB limit ({max_b} B).", EXIT_LIMIT)
        if self.use_sync:
            if size >= AUTO_CHUNK_THRESHOLD:
                return self.upload_large(channel, local_path, remote_path, chunk_mb=chunk_mb, progress_cb=progress_cb)
            raw = open(local_path, "rb").read()
            try:
                txt = raw.decode("utf-8")
                return _http_json(f"{self.cfg['sync_url']}/api/vsargan/write", "POST", self._sync_headers(), {
                    "channel": channel, "path": remote_path, "content": txt, "encoding": "utf-8",
                })
            except UnicodeDecodeError:
                return _http_json(f"{self.cfg['sync_url']}/api/vsargan/write", "POST", self._sync_headers(), {
                    "channel": channel, "path": remote_path, "content": base64.b64encode(raw).decode("ascii"), "encoding": "base64",
                })
        # MCP mode
        if channel not in ("dev", "beta", "stable"):
            raise VSArganError(f"Channel '{channel}' write requires VSArgan Sync Server (--sync-url).", EXIT_USAGE)
        if size > 12 * 1024 * 1024:
            raise VSArganError("Files >12 MiB require VSArgan Sync Server for 1 GiB chunked streaming upload.", EXIT_LIMIT)
        raw = open(local_path, "rb").read()
        try:
            txt = raw.decode("utf-8")
            return self._mcp_call("argan_push_file", {"channel": channel, "rel_path": remote_path, "content": txt})
        except UnicodeDecodeError:
            return self._mcp_call("argan_push_file", {"channel": channel, "rel_path": remote_path, "content_b64": base64.b64encode(raw).decode("ascii")})

    def upload_large(self, channel: str, local_path: str, remote_path: str, chunk_mb: int = None, progress_cb=None) -> dict:
        if not self.use_sync:
            raise VSArganError("1 GiB resumable chunked upload requires VSArgan Sync Server (configure sync_url).", EXIT_USAGE)
        if not os.path.isfile(local_path):
            raise VSArganError(f"Local file not found: {local_path}", EXIT_USAGE)
        size = os.path.getsize(local_path)
        max_b = self.cfg["max_upload_bytes"]
        if size > max_b:
            raise VSArganError(f"File size {size} B exceeds 1 GiB limit ({max_b} B).", EXIT_LIMIT)
        chunk_bytes = max(65536, min(64 * 1024 * 1024, int((chunk_mb or self.cfg.get("chunk_mb") or 8) * 1024 * 1024)))
        sha256 = _sha256_file(local_path)
        hdrs = self._sync_headers()
        init = _http_json(f"{self.cfg['sync_url']}/api/vsargan/upload/init", "POST", hdrs, {
            "channel": channel,
            "path": remote_path,
            "size": size,
            "sha256": sha256,
            "chunk_size": chunk_bytes,
        })
        uid = init["upload_id"]
        csize = int(init["chunk_size"])
        total = int(init["total_chunks"])
        received = set(init.get("received_chunks") or [])
        t0 = time.time()
        sent_bytes = 0
        with open(local_path, "rb") as f:
            for idx in range(total):
                f.seek(idx * csize)
                buf = f.read(csize)
                if idx in received:
                    sent_bytes += len(buf)
                    continue
                c_sha = hashlib.sha256(buf).hexdigest()
                ch_hdrs = dict(hdrs)
                ch_hdrs["X-Chunk-Sha256"] = c_sha
                _http_put_bytes(f"{self.cfg['sync_url']}/api/vsargan/upload/{uid}/chunk/{idx}", buf, ch_hdrs)
                sent_bytes += len(buf)
                if progress_cb:
                    elapsed = max(0.05, time.time() - t0)
                    mbps = (sent_bytes / (1024 * 1024)) / elapsed
                    progress_cb(idx + 1, total, sent_bytes, size, mbps)
        return _http_json(f"{self.cfg['sync_url']}/api/vsargan/upload/{uid}/complete", "POST", hdrs, {"sha256": sha256})

    def promote(self, from_ch: str, to_ch: str, rel_path: str) -> dict:
        if self.use_sync:
            return _http_json(f"{self.cfg['sync_url']}/api/vsargan/promote", "POST", self._sync_headers(), {
                "from_channel": from_ch, "to_channel": to_ch, "path": rel_path,
            })
        return self._mcp_call("argan_promote_file", {"from_channel": from_ch, "to_channel": to_ch, "rel_path": rel_path})

    def delete_file(self, channel: str, rel_path: str) -> dict:
        if self.use_sync:
            qs = urllib.parse.urlencode({"channel": channel, "path": rel_path})
            return _http_json(f"{self.cfg['sync_url']}/api/vsargan/file?{qs}", "DELETE", self._sync_headers())
        return self._mcp_call("argan_delete_file", {"channel": channel, "rel_path": rel_path})

    def reload_backend(self) -> dict:
        if self.use_sync:
            return _http_json(f"{self.cfg['sync_url']}/api/vsargan/reload", "POST", self._sync_headers(), {})
        return self._mcp_call("argan_reload_backend", {})


def _load_ignore_patterns(local_dir: str) -> list:
    pats = ["__pycache__/*", "*.pyc", ".git/*", "node_modules/*", "*.db", "*.sqlite*", "*.key", ".env", ".vsargan_tmp/*"]
    ig_path = os.path.join(local_dir, ".vsarganignore")
    if not os.path.isfile(ig_path):
        ig_path = os.path.join(PROJECT_ROOT, ".vsarganignore")
    if os.path.isfile(ig_path):
        for line in open(ig_path, "r", encoding="utf-8"):
            s = line.strip()
            if s and not s.startswith("#"):
                pats.append(s)
    return pats


def _is_ignored(rel_path: str, pats: list) -> bool:
    rel = rel_path.replace("\\", "/")
    base = os.path.basename(rel)
    for pat in pats:
        p = pat.rstrip("/")
        if rel == p or rel.startswith(p + "/") or fnmatch.fnmatch(rel, pat) or fnmatch.fnmatch(base, pat):
            return True
    return False


def sync_directory(client: VSArganClient, local_dir: str, channel: str, dry_run: bool = False, delete_remote: bool = False, chunk_mb: int = 8) -> dict:
    local_dir = os.path.abspath(local_dir)
    if not os.path.isdir(local_dir):
        raise VSArganError(f"Local directory not found: {local_dir}", EXIT_USAGE)
    pats = _load_ignore_patterns(local_dir)
    remote = client.list_files(channel, "", recursive=True)
    remote_map = {e["path"]: e for e in (remote.get("entries") or []) if e.get("type") == "file"}

    uploaded, skipped, deleted = [], [], []
    local_files = set()
    for dp, dirs, files in os.walk(local_dir):
        dirs[:] = [d for d in sorted(dirs) if not _is_ignored(os.path.relpath(os.path.join(dp, d), local_dir), pats)]
        for fn in sorted(files):
            fp = os.path.join(dp, fn)
            rel = os.path.relpath(fp, local_dir).replace("\\", "/")
            if _is_ignored(rel, pats):
                continue
            local_files.add(rel)
            st = os.stat(fp)
            r_ent = remote_map.get(rel)
            # Fast skip if exact size and local isn't newer (when remote has mtime)
            if r_ent and r_ent.get("size") == st.st_size and r_ent.get("mtime") and int(st.st_mtime) <= int(r_ent["mtime"]):
                skipped.append(rel)
                continue
            if dry_run:
                uploaded.append({"path": rel, "bytes": st.st_size, "dry_run": True})
            else:
                client.push_file(channel, fp, rel, chunk_mb=chunk_mb)
                uploaded.append({"path": rel, "bytes": st.st_size})

    if delete_remote:
        for rpath in sorted(set(remote_map.keys()) - local_files):
            if _is_ignored(rpath, pats):
                continue
            if dry_run:
                deleted.append({"path": rpath, "dry_run": True})
            else:
                client.delete_file(channel, rpath)
                deleted.append({"path": rpath})

    return {"ok": True, "channel": channel, "local_dir": local_dir, "dry_run": dry_run, "uploaded": uploaded, "skipped_count": len(skipped), "deleted": deleted}


AI_TOOL_SCHEMA = [
    {"name": "vsargan_status", "description": "Check VSArgan transport (sync/mcp), upload limit (1 GiB), and server capabilities.", "inputSchema": {"type": "object", "properties": {}}},
    {"name": "vsargan_channel", "description": "Get or set the active default deployment channel (dev, beta, or stable).", "inputSchema": {"type": "object", "properties": {"channel": {"type": "string", "enum": ["dev", "beta", "stable"]}}}},
    {"name": "vsargan_ls", "description": "List files inside a channel (dev, beta, stable, backend, sdk).", "inputSchema": {"type": "object", "properties": {"channel": {"type": "string", "default": "dev"}, "subpath": {"type": "string", "default": ""}, "recursive": {"type": "boolean", "default": False}}, "required": ["channel"]}},
    {"name": "vsargan_read", "description": "Read a remote file (UTF-8 or base64).", "inputSchema": {"type": "object", "properties": {"channel": {"type": "string"}, "path": {"type": "string"}}, "required": ["channel", "path"]}},
    {"name": "vsargan_push", "description": "Push a local file to a server channel (auto-uses 1 GiB chunked streaming above 4 MiB).", "inputSchema": {"type": "object", "properties": {"channel": {"type": "string"}, "local_path": {"type": "string"}, "remote_path": {"type": "string"}}, "required": ["channel", "local_path", "remote_path"]}},
    {"name": "vsargan_upload_large", "description": "Resumable SHA-256 verified chunked upload up to 1 GiB (1,073,741,824 B).", "inputSchema": {"type": "object", "properties": {"channel": {"type": "string"}, "local_path": {"type": "string"}, "remote_path": {"type": "string"}, "chunk_mb": {"type": "integer", "default": 8}}, "required": ["channel", "local_path", "remote_path"]}},
    {"name": "vsargan_sync", "description": "Sync a local directory to a channel respecting .vsarganignore.", "inputSchema": {"type": "object", "properties": {"local_dir": {"type": "string"}, "channel": {"type": "string", "default": "dev"}, "dry_run": {"type": "boolean", "default": False}}, "required": ["local_dir"]}},
    {"name": "vsargan_promote", "description": "Promote a file or directory across channels (e.g. dev -> beta or dev -> stable).", "inputSchema": {"type": "object", "properties": {"from_channel": {"type": "string"}, "to_channel": {"type": "string"}, "path": {"type": "string"}}, "required": ["from_channel", "to_channel", "path"]}},
    {"name": "vsargan_rm", "description": "Delete a single remote file from a channel.", "inputSchema": {"type": "object", "properties": {"channel": {"type": "string"}, "path": {"type": "string"}}, "required": ["channel", "path"]}},
    {"name": "vsargan_reload", "description": "Syntax-check backend/app.py and send SIGHUP to Gunicorn.", "inputSchema": {"type": "object", "properties": {}}},
]


def run_stdio_mcp(client: VSArganClient):
    """Minimal zero-dependency stdio MCP JSON-RPC 2.0 server for AI agents."""
    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        try:
            req = json.loads(line)
        except json.JSONDecodeError:
            sys.stdout.write(json.dumps({"jsonrpc": "2.0", "id": None, "error": {"code": -32700, "message": "Parse error"}}) + "\n")
            sys.stdout.flush()
            continue
        mid = req.get("id")
        method = req.get("method") or ""
        params = req.get("params") or {}
        if method.startswith("notifications/"):
            continue
        try:
            if method == "initialize":
                res = {
                    "protocolVersion": params.get("protocolVersion") or "2024-11-05",
                    "capabilities": {"tools": {"listChanged": False}},
                    "serverInfo": {"name": "vsargan-ai-cli", "version": "1.0.0"},
                }
            elif method == "ping":
                res = {}
            elif method == "tools/list":
                res = {"tools": AI_TOOL_SCHEMA}
            elif method == "tools/call":
                name = params.get("name")
                a = params.get("arguments") or {}
                if name == "vsargan_status":
                    out = client.status()
                elif name == "vsargan_channel":
                    ch = a.get("channel")
                    if ch:
                        if ch not in ("dev", "beta", "stable"):
                            raise VSArganError("Channel must be dev, beta, or stable", EXIT_USAGE)
                        client.cfg["default_channel"] = ch
                        save_config(client.cfg)
                    out = {"ok": True, "default_channel": client.cfg.get("default_channel", "dev"), "config_path": CONFIG_PATH}
                elif name == "vsargan_ls":
                    out = client.list_files(a["channel"], a.get("subpath", ""), bool(a.get("recursive", False)))
                elif name == "vsargan_read":
                    out = client.read_file(a["channel"], a["path"])
                elif name == "vsargan_push":
                    out = client.push_file(a["channel"], a["local_path"], a["remote_path"])
                elif name == "vsargan_upload_large":
                    out = client.upload_large(a["channel"], a["local_path"], a["remote_path"], chunk_mb=a.get("chunk_mb"))
                elif name == "vsargan_sync":
                    out = sync_directory(client, a["local_dir"], a.get("channel", "dev"), dry_run=bool(a.get("dry_run", False)))
                elif name == "vsargan_promote":
                    out = client.promote(a["from_channel"], a["to_channel"], a["path"])
                elif name == "vsargan_rm":
                    out = client.delete_file(a["channel"], a["path"])
                elif name == "vsargan_reload":
                    out = client.reload_backend()
                else:
                    raise VSArganError(f"Unknown tool: {name}", EXIT_USAGE)
                res = {"content": [{"type": "text", "text": json.dumps(out, ensure_ascii=False, indent=2)}]}
            else:
                res = {}
            sys.stdout.write(json.dumps({"jsonrpc": "2.0", "id": mid, "result": res}, ensure_ascii=False) + "\n")
        except Exception as e:
            sys.stdout.write(json.dumps({"jsonrpc": "2.0", "id": mid, "error": {"code": -32000, "message": str(e)}}, ensure_ascii=False) + "\n")
        sys.stdout.flush()


def _emit(data, as_json: bool):
    if as_json:
        print(json.dumps(data, ensure_ascii=False, indent=2))
    elif isinstance(data, dict):
        print(json.dumps(data, ensure_ascii=False, indent=2))
    else:
        print(data)


def main():
    parser = argparse.ArgumentParser(prog="vsargan", description="VSArgan AI CLI — VSCodium sync, 1 GiB resumable upload & stdio MCP bridge")
    parser.add_argument("--json", action="store_true", help="Emit strict machine-readable JSON")
    parser.add_argument("--mode", choices=["auto", "sync", "mcp"], default="auto", help="Force transport mode")
    parser.add_argument("--mcp-stdio", action="store_true", help="Start stdio MCP server for AI agents")
    sub = parser.add_subparsers(dest="cmd")

    sub.add_parser("status", help="Show server connection, transport, and 1 GiB limit")
    sub.add_parser("ai-schema", help="Output compact JSON schema of all VSArgan AI tools")
    sub.add_parser("mcp-stdio", help="Start stdio MCP JSON-RPC 2.0 server")
    sub.add_parser("ide", help="Launch customized local VSCodium (VSArgan) instance")
    sub.add_parser("reload", help="Syntax-check backend/app.py and reload Gunicorn")

    p_cfg = sub.add_parser("config", help="Manage ~/.config/vsargan/config.json (mode 0600)")
    p_cfg_sub = p_cfg.add_subparsers(dest="cfg_cmd")
    p_cfg_init = p_cfg_sub.add_parser("init")
    p_cfg_init.add_argument("--sync-url", default="")
    p_cfg_init.add_argument("--token", default="")
    p_cfg_init.add_argument("--mcp-url", default="")
    p_cfg_init.add_argument("--mcp-token", default="")
    p_cfg_init.add_argument("--default-channel", default=None, choices=["dev", "beta", "stable"])
    p_cfg_init.add_argument("--chunk-mb", type=int, default=8)
    p_cfg_sub.add_parser("show")

    p_ch = sub.add_parser("channel", help="Get or set active default channel (dev / beta / stable)")
    p_ch.add_argument("name", nargs="?", default="", choices=["", "dev", "beta", "stable"])

    p_ls = sub.add_parser("ls", help="List files in channel")
    p_ls.add_argument("channel", nargs="?", default=None, choices=CHANNELS)
    p_ls.add_argument("subpath", nargs="?", default="")
    p_ls.add_argument("-r", "--recursive", action="store_true")

    p_read = sub.add_parser("read", help="Read remote file")
    p_read.add_argument("channel", choices=CHANNELS)
    p_read.add_argument("path")
    p_read.add_argument("--encoding", choices=["auto", "utf-8", "base64"], default="auto")

    p_push = sub.add_parser("push", help="Push local file to server channel")
    p_push.add_argument("channel", choices=CHANNELS)
    p_push.add_argument("local_file")
    p_push.add_argument("remote_path")
    p_push.add_argument("--chunk-mb", type=int, default=8)

    p_up = sub.add_parser("upload", help="Resumable 1 GiB chunked upload with SHA-256")
    p_up.add_argument("channel", choices=CHANNELS)
    p_up.add_argument("local_file")
    p_up.add_argument("remote_path")
    p_up.add_argument("--chunk-mb", type=int, default=8)

    p_sync = sub.add_parser("sync", help="Sync local directory to channel")
    p_sync.add_argument("local_dir")
    p_sync.add_argument("--channel", default=None, choices=CHANNELS)
    p_sync.add_argument("--dry-run", action="store_true")
    p_sync.add_argument("--delete", action="store_true")
    p_sync.add_argument("--watch", action="store_true")
    p_sync.add_argument("--interval", type=float, default=2.0)
    p_sync.add_argument("--chunk-mb", type=int, default=8)

    p_diff = sub.add_parser("diff", help="Unified diff between two channels for a file")
    p_diff.add_argument("channel_a", choices=CHANNELS)
    p_diff.add_argument("channel_b", choices=CHANNELS)
    p_diff.add_argument("path")

    p_pro = sub.add_parser("promote", help="Promote file/dir across channels")
    p_pro.add_argument("from_channel", choices=CHANNELS)
    p_pro.add_argument("to_channel", choices=("dev", "beta", "stable"))
    p_pro.add_argument("path")

    p_rm = sub.add_parser("rm", help="Delete remote file")
    p_rm.add_argument("channel", choices=CHANNELS)
    p_rm.add_argument("path")

    args = parser.parse_args()
    cfg = load_config()
    client = VSArganClient(cfg, mode=args.mode)

    try:
        if args.mcp_stdio or args.cmd == "mcp-stdio":
            run_stdio_mcp(client)
            return EXIT_OK

        if args.cmd == "ai-schema":
            _emit({
                "name": "vsargan",
                "version": "1.0.0",
                "max_upload_bytes": MAX_UPLOAD_BYTES,
                "exit_codes": {"0": "ok", "1": "error", "2": "usage", "3": "auth", "4": "limit_exceeded"},
                "tools": AI_TOOL_SCHEMA,
            }, True)
            return EXIT_OK

        if args.cmd == "ide":
            launcher = os.path.join(PROJECT_ROOT, "scripts", "launch-vsargan.sh")
            if not os.path.isfile(launcher):
                raise VSArganError(f"Launcher not found: {launcher}")
            subprocess.Popen(
                [launcher],
                stdin=subprocess.DEVNULL,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
                start_new_session=True,
                close_fds=True,
            )
            _emit({"ok": True, "launched": launcher}, args.json)
            return EXIT_OK

        if args.cmd == "config":
            if args.cfg_cmd == "init":
                if args.sync_url:
                    cfg["sync_url"] = args.sync_url.rstrip("/")
                if args.token:
                    cfg["sync_token"] = args.token
                if args.mcp_url:
                    cfg["mcp_url"] = args.mcp_url.rstrip("/")
                if args.mcp_token:
                    cfg["mcp_token"] = args.mcp_token
                if args.default_channel:
                    cfg["default_channel"] = args.default_channel
                cfg["chunk_mb"] = max(1, min(64, int(args.chunk_mb)))
                save_config(cfg)
                _emit({"ok": True, "config_path": CONFIG_PATH, "mode": "0600"}, args.json)
                return EXIT_OK
            safe = dict(cfg)
            for k in ("sync_token", "mcp_token"):
                safe[k] = "***set***" if safe.get(k) else ""
            _emit({"ok": True, "config_path": CONFIG_PATH, "config": safe}, args.json)
            return EXIT_OK

        if args.cmd == "channel":
            if args.name:
                cfg["default_channel"] = args.name
                save_config(cfg)
                _emit({"ok": True, "default_channel": args.name, "config_path": CONFIG_PATH}, args.json)
            else:
                ch = cfg.get("default_channel", "dev")
                if args.json:
                    _emit({"ok": True, "default_channel": ch, "config_path": CONFIG_PATH}, True)
                else:
                    print(ch)
            return EXIT_OK

        if args.cmd == "status":
            _emit(client.status(), args.json)
        elif args.cmd == "ls":
            _emit(client.list_files(args.channel or cfg.get("default_channel", "dev"), args.subpath, args.recursive), args.json)
        elif args.cmd == "read":
            res = client.read_file(args.channel, args.path, args.encoding)
            if not args.json and res.get("encoding") == "utf-8":
                sys.stdout.write(res.get("content", ""))
            else:
                _emit(res, True)
        elif args.cmd == "push":
            def prog(i, tot, sent, sz, mbps):
                if not args.json:
                    sys.stderr.write(f"\r[{i}/{tot}] {sent/1048576:.1f}/{sz/1048576:.1f} MiB ({mbps:.1f} MB/s)")
                    sys.stderr.flush()
            res = client.push_file(args.channel, args.local_file, args.remote_path, chunk_mb=args.chunk_mb, progress_cb=prog)
            if not args.json:
                sys.stderr.write("\n")
            _emit(res, args.json)
        elif args.cmd == "upload":
            def prog(i, tot, sent, sz, mbps):
                if not args.json:
                    sys.stderr.write(f"\r[{i}/{tot}] {sent/1048576:.1f}/{sz/1048576:.1f} MiB ({mbps:.1f} MB/s)")
                    sys.stderr.flush()
            res = client.upload_large(args.channel, args.local_file, args.remote_path, chunk_mb=args.chunk_mb, progress_cb=prog)
            if not args.json:
                sys.stderr.write("\n")
            _emit(res, args.json)
        elif args.cmd == "sync":
            target_ch = args.channel or cfg.get("default_channel", "dev")
            if not args.watch:
                _emit(sync_directory(client, args.local_dir, target_ch, args.dry_run, args.delete, args.chunk_mb), args.json)
            else:
                sys.stderr.write(f"[VSArgan] Watching {args.local_dir} -> {target_ch} (Ctrl+C to stop)\n")
                while True:
                    res = sync_directory(client, args.local_dir, target_ch, args.dry_run, args.delete, args.chunk_mb)
                    if res["uploaded"] or res["deleted"]:
                        _emit(res, args.json)
                    time.sleep(max(0.5, args.interval))
        elif args.cmd == "diff":
            a = client.read_file(args.channel_a, args.path, "utf-8")
            b = client.read_file(args.channel_b, args.path, "utf-8")
            lines = list(difflib.unified_diff(
                (a.get("content") or "").splitlines(True),
                (b.get("content") or "").splitlines(True),
                fromfile=f"{args.channel_a}/{args.path}",
                tofile=f"{args.channel_b}/{args.path}",
            ))
            if args.json:
                _emit({"ok": True, "path": args.path, "diff": "".join(lines), "changed": bool(lines)}, True)
            else:
                sys.stdout.write("".join(lines) or "(no differences)\n")
        elif args.cmd == "promote":
            _emit(client.promote(args.from_channel, args.to_channel, args.path), args.json)
        elif args.cmd == "rm":
            _emit(client.delete_file(args.channel, args.path), args.json)
        elif args.cmd == "reload":
            _emit(client.reload_backend(), args.json)
        else:
            parser.print_help()
            return EXIT_USAGE
        return EXIT_OK
    except VSArganError as e:
        if args.json:
            print(json.dumps({"ok": False, "error": str(e), "exit_code": e.exit_code}, ensure_ascii=False))
        else:
            print(f"ERROR: {e}", file=sys.stderr)
        return e.exit_code
    except KeyboardInterrupt:
        return 130


if __name__ == "__main__":
    sys.exit(main())
