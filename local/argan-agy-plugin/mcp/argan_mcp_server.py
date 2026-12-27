#!/usr/bin/env python3
"""Argan DEV/Beta/Stable MCP Server (JSON-RPC 2.0 over Stdio, zero external dependencies)."""

import base64
import json
import os
import re
import shutil
import signal
import subprocess
import sys

PROJECT_ROOT = "/projekty/argan"
CHANNEL_ROOTS = {
    "dev": "/projekty/argan/frontend/dev",
    "beta": "/projekty/argan/frontend/beta",
    "stable": "/projekty/argan/frontend",
}
EXTRA_ROOTS = {
    "backend": "/projekty/argan/backend",
    "sdk": "/projekty/argan/sdk",
}
CLI_PATH = "/projekty/argan/sdk/argan-cli.py"
PROTECTED_EXTS = (".db", ".db-wal", ".db-shm", ".sqlite", ".sqlite3")


def _resolve_channel_root(channel: str, allow_extra: bool = False) -> str:
    ch = str(channel or "").strip().lower()
    if ch in CHANNEL_ROOTS:
        return os.path.realpath(CHANNEL_ROOTS[ch])
    if allow_extra and ch in EXTRA_ROOTS:
        return os.path.realpath(EXTRA_ROOTS[ch])
    raise ValueError(f"Invalid channel '{channel}'. Expected: dev, beta, stable" + (", backend, sdk" if allow_extra else ""))


def _safe_channel_path(channel: str, rel_path: str, allow_extra: bool = False, allow_root: bool = False) -> str:
    ch = str(channel or "").strip().lower()
    root = _resolve_channel_root(ch, allow_extra=allow_extra)
    clean = str(rel_path or "").strip().replace("\\", "/").lstrip("/")
    if not clean:
        if allow_root:
            return root
        raise ValueError("rel_path is required")
    parts = [p for p in clean.split("/") if p]
    if ".." in parts:
        raise ValueError("Path traversal ('..') is forbidden")
    if ch == "stable" and parts and parts[0] in ("dev", "beta"):
        raise ValueError("Cannot access dev/ or beta/ through 'stable' channel; specify channel='dev' or 'beta'")
    target = os.path.realpath(os.path.join(root, *parts))
    if target != root and not target.startswith(root + os.sep):
        raise ValueError("Resolved path escapes channel root")
    if target.lower().endswith(PROTECTED_EXTS):
        raise ValueError("Database files are protected and cannot be accessed via MCP")
    return target


TOOLS = [
    {
        "name": "argan_list_dev_games",
        "description": "List all games deployed on a channel (dev, beta, or stable) with their runtime and entry file.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "channel": {"type": "string", "enum": ["dev", "beta", "stable"], "default": "dev"}
            }
        }
    },
    {
        "name": "argan_list_runtimes",
        "description": "Return all supported client-side runtimes and Argan SDK file paths.",
        "inputSchema": {"type": "object", "properties": {}}
    },
    {
        "name": "argan_list_files",
        "description": "List files and directories inside a channel (dev, beta, stable, backend, sdk).",
        "inputSchema": {
            "type": "object",
            "properties": {
                "channel": {"type": "string", "enum": ["dev", "beta", "stable", "backend", "sdk"], "default": "dev"},
                "subpath": {"type": "string", "description": "Optional relative subdirectory, e.g. 'js' or 'hry/xonolite'"},
                "recursive": {"type": "boolean", "default": False}
            },
            "required": ["channel"]
        }
    },
    {
        "name": "argan_read_file",
        "description": "Read and return a file from dev, beta, stable, backend, or sdk (UTF-8 text or base64 for binary).",
        "inputSchema": {
            "type": "object",
            "properties": {
                "channel": {"type": "string", "enum": ["dev", "beta", "stable", "backend", "sdk"]},
                "rel_path": {"type": "string", "description": "Relative path inside channel, e.g. 'index.html' or 'js/argan-sdk.js'"},
                "encoding": {"type": "string", "enum": ["utf-8", "base64"]},
                "start_line": {"type": "integer"},
                "end_line": {"type": "integer"}
            },
            "required": ["channel", "rel_path"]
        }
    },
    {
        "name": "argan_push_file",
        "description": "Write/push a UTF-8 text or base64 binary file into dev, beta, or stable channel.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "channel": {"type": "string", "enum": ["dev", "beta", "stable"]},
                "rel_path": {"type": "string", "description": "Target relative path inside channel"},
                "content": {"type": "string", "description": "UTF-8 file contents"},
                "content_b64": {"type": "string", "description": "Base64-encoded binary contents"},
                "create_dirs": {"type": "boolean", "default": True}
            },
            "required": ["channel", "rel_path"]
        }
    },
    {
        "name": "argan_delete_file",
        "description": "Delete a single file inside dev, beta, or stable channel.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "channel": {"type": "string", "enum": ["dev", "beta", "stable"]},
                "rel_path": {"type": "string"}
            },
            "required": ["channel", "rel_path"]
        }
    },
    {
        "name": "argan_promote_file",
        "description": "Copy/promote a file or directory (e.g. 'hry/xonolite' or 'js/argan-sdk.js') from one channel to another.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "from_channel": {"type": "string", "enum": ["dev", "beta", "stable"]},
                "to_channel": {"type": "string", "enum": ["dev", "beta", "stable"]},
                "rel_path": {"type": "string"}
            },
            "required": ["from_channel", "to_channel", "rel_path"]
        }
    },
    {
        "name": "argan_push_game",
        "description": "Deploy a game into <channel>/hry/<id>/ either from local source_dir or remotely via game_id + files array, and register in seznam.json.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "source_dir": {"type": "string", "description": "Local source directory (optional when files array is provided)"},
                "game_id": {"type": "string", "description": "Game slug for remote multi-file push"},
                "files": {
                    "type": "array",
                    "description": "Remote files to push: [{path, content | content_b64}]",
                    "items": {
                        "type": "object",
                        "properties": {
                            "path": {"type": "string"},
                            "content": {"type": "string"},
                            "content_b64": {"type": "string"}
                        },
                        "required": ["path"]
                    }
                },
                "channel": {"type": "string", "enum": ["dev", "beta", "stable"], "default": "dev"},
                "add_to_seznam": {"type": "boolean", "default": True}
            }
        }
    },
    {
        "name": "argan_reload_backend",
        "description": "Syntax-check /projekty/argan/backend/app.py and gracefully reload Gunicorn (SIGHUP).",
        "inputSchema": {"type": "object", "properties": {}}
    },
    {
        "name": "argan_scaffold_game",
        "description": "Scaffold a new Argan client-side game project using argan-cli.py init.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "game_id": {"type": "string", "description": "Lowercase slug, e.g. space-wasm"},
                "lang": {"type": "string", "enum": ["html5", "wasm", "rust", "cpp", "c", "python", "java", "exe"]},
                "name": {"type": "string", "description": "Display name of the game"},
                "dir": {"type": "string", "description": "Target directory path"}
            },
            "required": ["game_id", "lang", "dir"]
        }
    },
    {
        "name": "argan_validate_game",
        "description": "Validate an Argan game directory (info.json, index.html, entry file, .wasm header).",
        "inputSchema": {
            "type": "object",
            "properties": {"dir": {"type": "string"}},
            "required": ["dir"]
        }
    },
    {
        "name": "argan_build_rust_wasm",
        "description": "Compile a Rust game project directory to wasm32-unknown-unknown using argan-cli.py build.",
        "inputSchema": {
            "type": "object",
            "properties": {"dir": {"type": "string"}},
            "required": ["dir"]
        }
    }
]


def call_tool(name: str, args: dict) -> dict:
    if name == "argan_list_dev_games":
        ch = (args.get("channel") or "dev").strip().lower()
        root = _resolve_channel_root(ch, allow_extra=False)
        hry_dir = os.path.join(root, "hry")
        games = []
        if os.path.isdir(hry_dir):
            for d in sorted(os.listdir(hry_dir)):
                gd = os.path.join(hry_dir, d)
                if not os.path.isdir(gd):
                    continue
                info_p = os.path.join(gd, "info.json")
                info = {}
                if os.path.isfile(info_p):
                    try:
                        with open(info_p, "r", encoding="utf-8") as f:
                            info = json.load(f)
                    except Exception:
                        pass
                games.append({
                    "folder": d,
                    "name": info.get("name", d),
                    "runtime": info.get("runtime", "html5"),
                    "entry": info.get("entry", "index.html"),
                })
        return {"channel": ch, "games": games, "count": len(games)}

    if name == "argan_list_runtimes":
        return {
            "runtimes": ["wasm", "rust-wasm", "python-pyodide", "c-wasm", "cpp-wasm", "java-wasm", "exe-wasm", "html5"],
            "sdk": {
                "js": "/projekty/argan/frontend/dev/js/argan-sdk.js",
                "ts_types": "/projekty/argan/sdk/js/argan-sdk.d.ts",
                "rust": "/projekty/argan/sdk/rust/argan_sdk.rs",
                "cpp": "/projekty/argan/sdk/cpp/argan_sdk.h",
                "python": "/projekty/argan/sdk/python/argan_game.pyi",
                "cli": CLI_PATH,
            },
        }

    if name == "argan_list_files":
        ch = args["channel"]
        sub = args.get("subpath") or ""
        rec = bool(args.get("recursive", False))
        root = _resolve_channel_root(ch, allow_extra=True)
        target = _safe_channel_path(ch, sub, allow_extra=True, allow_root=True)
        if not os.path.isdir(target):
            raise FileNotFoundError(f"Directory not found: {sub or '/'}")
        entries = []
        if rec:
            for r, dirs, files in os.walk(target):
                if ch == "stable" and os.path.realpath(r) == root:
                    dirs[:] = [d for d in dirs if d not in ("dev", "beta")]
                for d in sorted(dirs):
                    rel = os.path.relpath(os.path.join(r, d), root).replace("\\", "/")
                    entries.append({"path": rel, "type": "dir"})
                for fn in sorted(files):
                    fp = os.path.join(r, fn)
                    if fp.lower().endswith(PROTECTED_EXTS):
                        continue
                    rel = os.path.relpath(fp, root).replace("\\", "/")
                    entries.append({"path": rel, "type": "file", "size": os.path.getsize(fp)})
                if len(entries) >= 500:
                    break
        else:
            for fn in sorted(os.listdir(target)):
                if ch == "stable" and os.path.realpath(target) == root and fn in ("dev", "beta"):
                    continue
                fp = os.path.join(target, fn)
                if fp.lower().endswith(PROTECTED_EXTS):
                    continue
                rel = os.path.relpath(fp, root).replace("\\", "/")
                if os.path.isdir(fp):
                    entries.append({"path": rel, "type": "dir"})
                else:
                    entries.append({"path": rel, "type": "file", "size": os.path.getsize(fp)})
        return {"channel": ch, "subpath": sub, "count": len(entries), "entries": entries[:500]}

    if name == "argan_read_file":
        ch = args["channel"]
        rel_path = args["rel_path"]
        target = _safe_channel_path(ch, rel_path, allow_extra=True, allow_root=False)
        if not os.path.isfile(target):
            raise FileNotFoundError(f"File not found: {rel_path}")
        raw = open(target, "rb").read()
        enc = (args.get("encoding") or "").strip().lower()
        if enc == "base64":
            return {
                "channel": ch,
                "rel_path": rel_path,
                "encoding": "base64",
                "bytes": len(raw),
                "content_b64": base64.b64encode(raw).decode("ascii"),
            }
        try:
            text = raw.decode("utf-8")
            lines = text.splitlines()
            s_line = args.get("start_line")
            e_line = args.get("end_line")
            if s_line is not None or e_line is not None:
                lo = max(1, int(s_line or 1)) - 1
                hi = int(e_line) if e_line is not None else len(lines)
                text = "\n".join(lines[lo:hi])
            return {
                "channel": ch,
                "rel_path": rel_path,
                "encoding": "utf-8",
                "bytes": len(raw),
                "total_lines": len(lines),
                "content": text,
            }
        except UnicodeDecodeError:
            return {
                "channel": ch,
                "rel_path": rel_path,
                "encoding": "base64",
                "bytes": len(raw),
                "content_b64": base64.b64encode(raw).decode("ascii"),
            }

    if name == "argan_push_file":
        ch = args["channel"]
        rel_path = args["rel_path"]
        target = _safe_channel_path(ch, rel_path, allow_extra=False, allow_root=False)
        create_dirs = bool(args.get("create_dirs", True))
        if create_dirs:
            os.makedirs(os.path.dirname(target), exist_ok=True)
        if "content_b64" in args and args["content_b64"] is not None:
            raw = base64.b64decode(args["content_b64"], validate=True)
        elif "content" in args and args["content"] is not None:
            raw = str(args["content"]).encode("utf-8")
        else:
            raise ValueError("Provide either 'content' (UTF-8) or 'content_b64' (base64)")
        with open(target, "wb") as f:
            f.write(raw)
        return {"ok": True, "channel": ch, "rel_path": rel_path, "abs_path": target, "bytes": len(raw)}

    if name == "argan_delete_file":
        ch = args["channel"]
        rel_path = args["rel_path"]
        target = _safe_channel_path(ch, rel_path, allow_extra=False, allow_root=False)
        if not os.path.isfile(target):
            raise FileNotFoundError(f"File not found (or is a directory): {rel_path}")
        os.remove(target)
        return {"ok": True, "channel": ch, "rel_path": rel_path, "deleted": True}

    if name == "argan_promote_file":
        from_ch = args["from_channel"]
        to_ch = args["to_channel"]
        rel_path = args["rel_path"]
        if from_ch == to_ch:
            raise ValueError("from_channel and to_channel must differ")
        src = _safe_channel_path(from_ch, rel_path, allow_extra=False, allow_root=False)
        dst = _safe_channel_path(to_ch, rel_path, allow_extra=False, allow_root=False)
        if not os.path.exists(src):
            raise FileNotFoundError(f"Source not found in {from_ch}: {rel_path}")
        if os.path.isdir(src):
            if os.path.exists(dst):
                shutil.rmtree(dst)
            shutil.copytree(src, dst)
            return {"ok": True, "type": "dir", "from": from_ch, "to": to_ch, "rel_path": rel_path}
        os.makedirs(os.path.dirname(dst), exist_ok=True)
        shutil.copy2(src, dst)
        return {"ok": True, "type": "file", "from": from_ch, "to": to_ch, "rel_path": rel_path, "bytes": os.path.getsize(dst)}

    if name == "argan_push_game":
        ch = (args.get("channel") or "dev").strip().lower()
        add_seznam = bool(args.get("add_to_seznam", True))
        ch_root = _resolve_channel_root(ch, allow_extra=False)
        hry_dir = os.path.join(ch_root, "hry")
        remote_files = args.get("files")

        if isinstance(remote_files, list) and remote_files:
            gid = str(args.get("game_id") or "").strip().lower()
            if not re.fullmatch(r"[a-z0-9][a-z0-9_-]{1,48}", gid):
                raise ValueError(f"Invalid game_id: {gid}")
            dst_dir = os.path.join(hry_dir, gid)
            os.makedirs(dst_dir, exist_ok=True)
            copied = 0
            for item in remote_files:
                rel = str(item.get("path") or "").strip().replace("\\", "/").lstrip("/")
                if not rel or ".." in rel.split("/"):
                    raise ValueError(f"Invalid file path: {rel}")
                df = os.path.realpath(os.path.join(dst_dir, rel))
                if not df.startswith(os.path.realpath(dst_dir) + os.sep):
                    raise ValueError("Path escapes game dir")
                os.makedirs(os.path.dirname(df), exist_ok=True)
                if item.get("content_b64") is not None:
                    raw = base64.b64decode(item["content_b64"], validate=True)
                else:
                    raw = str(item.get("content") or "").encode("utf-8")
                with open(df, "wb") as wf:
                    wf.write(raw)
                copied += 1
        else:
            src_dir = os.path.realpath(args.get("source_dir") or "")
            if not src_dir or not os.path.isdir(src_dir):
                raise FileNotFoundError(f"source_dir not found: {src_dir}")
            info_p = os.path.join(src_dir, "info.json")
            if not os.path.isfile(info_p):
                raise FileNotFoundError("source_dir must contain info.json")
            with open(info_p, "r", encoding="utf-8") as f:
                info = json.load(f)
            gid = str(info.get("id") or os.path.basename(src_dir)).strip().lower()
            if not re.fullmatch(r"[a-z0-9][a-z0-9_-]{1,48}", gid):
                raise ValueError(f"Invalid game id: {gid}")
            dst_dir = os.path.join(hry_dir, gid)
            os.makedirs(dst_dir, exist_ok=True)
            copied = 0
            for r, _, fnames in os.walk(src_dir):
                if f"{os.sep}target{os.sep}" in r or r.endswith(f"{os.sep}target"):
                    continue
                for fn in fnames:
                    sf = os.path.join(r, fn)
                    rel = os.path.relpath(sf, src_dir)
                    df = os.path.join(dst_dir, rel)
                    os.makedirs(os.path.dirname(df), exist_ok=True)
                    shutil.copy2(sf, df)
                    copied += 1

        if add_seznam:
            sez_p = os.path.join(hry_dir, "seznam.json")
            arr = []
            if os.path.isfile(sez_p):
                with open(sez_p, "r", encoding="utf-8") as f:
                    arr = json.load(f)
            arr = [x for x in arr if x != gid]
            arr.insert(0, gid)
            with open(sez_p, "w", encoding="utf-8") as f:
                json.dump(arr, f, ensure_ascii=False, indent=2)
        return {"ok": True, "channel": ch, "id": gid, "copied_files": copied, "dst": dst_dir}

    if name == "argan_reload_backend":
        app_py = "/projekty/argan/backend/app.py"
        chk = subprocess.run(["python3", "-m", "py_compile", app_py], capture_output=True, text=True, timeout=15)
        if chk.returncode != 0:
            return {"ok": False, "error": chk.stderr.strip()}
        ps = subprocess.run(["pgrep", "-f", "gunicorn.*app:app"], capture_output=True, text=True)
        pids = [int(x) for x in ps.stdout.split() if x.isdigit()]
        if not pids:
            return {"ok": False, "error": "Gunicorn process not found"}
        master_pid = min(pids)
        os.kill(master_pid, signal.SIGHUP)
        return {"ok": True, "reloaded_pid": master_pid}

    if name == "argan_scaffold_game":
        cmd = ["python3", CLI_PATH, "init", args["game_id"], "--lang", args["lang"], "--dir", args["dir"]]
        if args.get("name"):
            cmd += ["--name", args["name"]]
        p = subprocess.run(cmd, capture_output=True, text=True, timeout=30)
        return {"returncode": p.returncode, "stdout": p.stdout.strip(), "stderr": p.stderr.strip()}

    if name == "argan_validate_game":
        p = subprocess.run(["python3", CLI_PATH, "validate", args["dir"]], capture_output=True, text=True, timeout=30)
        return {"returncode": p.returncode, "stdout": p.stdout.strip(), "stderr": p.stderr.strip()}

    if name == "argan_build_rust_wasm":
        p = subprocess.run(["python3", CLI_PATH, "build", args["dir"]], capture_output=True, text=True, timeout=120)
        return {"returncode": p.returncode, "stdout": p.stdout.strip(), "stderr": p.stderr.strip()}

    raise ValueError(f"Unknown tool: {name}")


def read_message():
    line = sys.stdin.buffer.readline()
    if not line:
        return None
    if line.lower().startswith(b"content-length:"):
        length = int(line.split(b":", 1)[1].strip())
        while True:
            hdr = sys.stdin.buffer.readline()
            if not hdr or hdr in (b"\r\n", b"\n"):
                break
        body = sys.stdin.buffer.read(length)
        return json.loads(body.decode("utf-8")), True
    return json.loads(line.decode("utf-8")), False


def write_message(payload: dict, use_lsp_framing: bool):
    raw = json.dumps(payload, ensure_ascii=False)
    if use_lsp_framing:
        b = raw.encode("utf-8")
        sys.stdout.buffer.write(f"Content-Length: {len(b)}\r\n\r\n".encode("ascii") + b)
        sys.stdout.buffer.flush()
    else:
        sys.stdout.write(raw + "\n")
        sys.stdout.flush()


def main():
    while True:
        item = read_message()
        if item is None:
            break
        req, framed = item
        mid = req.get("id")
        method = req.get("method")
        params = req.get("params") or {}

        if method == "notifications/initialized":
            continue
        try:
            if method == "initialize":
                res = {
                    "protocolVersion": "2024-11-05",
                    "capabilities": {"tools": {}},
                    "serverInfo": {"name": "argan-dev-mcp", "version": "1.1.0"},
                }
            elif method == "tools/list":
                res = {"tools": TOOLS}
            elif method == "tools/call":
                tname = params.get("name", "")
                targs = params.get("arguments") or {}
                out = call_tool(tname, targs)
                res = {"content": [{"type": "text", "text": json.dumps(out, ensure_ascii=False, indent=2)}]}
            else:
                res = {}
            if mid is not None:
                write_message({"jsonrpc": "2.0", "id": mid, "result": res}, framed)
        except Exception as exc:
            if mid is not None:
                write_message({"jsonrpc": "2.0", "id": mid, "error": {"code": -32000, "message": str(exc)}}, framed)


if __name__ == "__main__":
    main()
