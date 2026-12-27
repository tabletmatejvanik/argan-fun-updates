#!/usr/bin/env python3
import hashlib
import json
import os
import subprocess
import sys
import tempfile
import threading
import time
import urllib.error
import urllib.request

sys.path.insert(0, "/home/mates/Projekty/vsargan/server")
import vsargan_sync_server as srv
from http.server import ThreadingHTTPServer

CLI = "/home/mates/Projekty/vsargan/cli/vsargan_cli.py"
TOKEN = "vsargan_test_token_1234567890abcdef"


_DIRECT_OPENER = urllib.request.build_opener(urllib.request.ProxyHandler({}))


def req_json(url, method="GET", body=None, token=TOKEN):
    data = json.dumps(body).encode() if body is not None else None
    hdrs = {"Content-Type": "application/json"}
    if token:
        hdrs["Authorization"] = f"Bearer {token}"
    req = urllib.request.Request(url, data=data, headers=hdrs, method=method)
    try:
        with _DIRECT_OPENER.open(req, timeout=15) as r:
            return r.status, json.loads(r.read().decode())
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read().decode())


def run_cli(env, *args):
    p = subprocess.run([sys.executable, CLI, *args], env=env, capture_output=True, text=True, timeout=30)
    return p.returncode, p.stdout, p.stderr


def main():
    with tempfile.TemporaryDirectory(prefix="vsargan_test_") as td:
        for d in ("frontend/dev", "frontend/beta", "backend", "sdk"):
            os.makedirs(os.path.join(td, d), exist_ok=True)
        with open(os.path.join(td, "backend", "app.py"), "w") as f:
            f.write("x = 1\n")

        class Args:
            root = td
            host = "127.0.0.1"
            port = 0
            token = TOKEN
            token_file = ""
            max_upload_bytes = 1024 * 1024 * 1024  # 1 GiB
            allow_backend = False
            cors_origin = "https://argan.fun"
            gunicorn_pid_file = ""

        cfg = srv.VSArganConfig(Args)
        httpd = ThreadingHTTPServer(("127.0.0.1", 0), srv.make_handler(cfg))
        port = httpd.server_address[1]
        base = f"http://127.0.0.1:{port}"
        th = threading.Thread(target=httpd.serve_forever, daemon=True)
        th.start()

        try:
            # 1) Health & Auth
            st, body = req_json(f"{base}/healthz", token=None)
            assert st == 200 and body["max_upload_bytes"] == 1073741824, (st, body)
            st, _ = req_json(f"{base}/api/vsargan/status", token="wrong")
            assert st == 401, st
            print("[PASS] healthz + 1 GiB reported + auth guard")

            # 2) Path traversal & protected file & backend lock
            st, _ = req_json(f"{base}/api/vsargan/write", "POST", {"channel": "dev", "path": "../../evil.txt", "content": "x"})
            assert st == 400, st
            st, _ = req_json(f"{base}/api/vsargan/write", "POST", {"channel": "dev", "path": "argan.db", "content": "x"})
            assert st == 403, st
            st, _ = req_json(f"{base}/api/vsargan/write", "POST", {"channel": "backend", "path": "app.py", "content": "x=2\n"})
            assert st == 403, st
            print("[PASS] path traversal + protected files + backend write lock")

            # 3) 1 GiB + 1 byte rejected immediately with HTTP 413
            st, body = req_json(f"{base}/api/vsargan/upload/init", "POST", {
                "channel": "dev", "path": "uploads/huge.bin", "size": 1073741824 + 1, "chunk_size": 8 * 1024 * 1024
            })
            assert st == 413, (st, body)
            print("[PASS] 1 GiB + 1 B rejected with HTTP 413")

            # 4) Lying client chunk overflow rejected with HTTP 413
            st, init = req_json(f"{base}/api/vsargan/upload/init", "POST", {
                "channel": "dev", "path": "uploads/lie.bin", "size": 100, "chunk_size": 65536
            })
            assert st == 200, init
            uid = init["upload_id"]
            req = urllib.request.Request(
                f"{base}/api/vsargan/upload/{uid}/chunk/0",
                data=b"A" * 200,
                headers={"Authorization": f"Bearer {TOKEN}", "Content-Type": "application/octet-stream"},
                method="PUT",
            )
            try:
                _DIRECT_OPENER.open(req)
                raise AssertionError("Expected 413")
            except urllib.error.HTTPError as e:
                assert e.code == 413, e.code
            print("[PASS] chunk byte-accounting overflow rejected with HTTP 413")

            # 5) Real CLI resumable multi-chunk upload + SHA-256 verification
            env = dict(os.environ, VSARGAN_SYNC_URL=base, VSARGAN_TOKEN=TOKEN)
            big_path = os.path.join(td, "sample_2m.bin")
            data_2m = os.urandom(3 * 200_000 + 1234)  # 601,234 B -> 10 chunks @ 64 KiB
            with open(big_path, "wb") as f:
                f.write(data_2m)
            expected_sha = hashlib.sha256(data_2m).hexdigest()

            # Direct server upload test with small 65536-byte chunks
            st, init2 = req_json(f"{base}/api/vsargan/upload/init", "POST", {
                "channel": "dev", "path": "uploads/sample.bin", "size": len(data_2m), "sha256": expected_sha, "chunk_size": 65536
            })
            assert st == 200 and init2["total_chunks"] == 10, init2
            uid2 = init2["upload_id"]
            # Upload first 3 chunks, verify resume endpoint sees [0,1,2]
            for i in range(3):
                chunk = data_2m[i * 65536:(i + 1) * 65536]
                r = urllib.request.Request(
                    f"{base}/api/vsargan/upload/{uid2}/chunk/{i}", data=chunk,
                    headers={"Authorization": f"Bearer {TOKEN}", "Content-Type": "application/octet-stream", "X-Chunk-Sha256": hashlib.sha256(chunk).hexdigest()},
                    method="PUT",
                )
                assert _DIRECT_OPENER.open(r).status == 200
            st, s_info = req_json(f"{base}/api/vsargan/upload/{uid2}/status")
            assert st == 200 and s_info["received_chunks"] == [0, 1, 2], s_info
            # Now run CLI upload — it should resume automatically and commit!
            rc, out, err = run_cli(env, "--json", "upload", "dev", big_path, "uploads/sample.bin", "--chunk-mb", "1")
            assert rc == 0, (rc, out, err)
            res = json.loads(out)
            assert res["ok"] and res["sha256"] == expected_sha and res["bytes"] == len(data_2m), res
            saved_sha = hashlib.sha256(open(os.path.join(td, "frontend/dev/uploads/sample.bin"), "rb").read()).hexdigest()
            assert saved_sha == expected_sha
            print("[PASS] chunked upload + resume status + SHA-256 atomic commit")

            # 6) CLI sync, diff, promote, reload
            sync_src = os.path.join(td, "local_src")
            os.makedirs(sync_src, exist_ok=True)
            with open(os.path.join(sync_src, "hello.html"), "w") as f:
                f.write("<h1>VSArgan</h1>\n")
            with open(os.path.join(sync_src, "secret.db"), "w") as f:
                f.write("ignore me")

            rc, out, err = run_cli(env, "--json", "sync", sync_src, "--channel", "dev")
            assert rc == 0, (rc, out, err)
            sres = json.loads(out)
            assert len(sres["uploaded"]) == 1 and sres["uploaded"][0]["path"] == "hello.html", sres
            assert not os.path.exists(os.path.join(td, "frontend/dev/secret.db"))

            rc, out, err = run_cli(env, "--json", "promote", "dev", "beta", "hello.html")
            assert rc == 0 and json.loads(out)["ok"], (rc, out, err)
            rc, out, err = run_cli(env, "--json", "diff", "dev", "beta", "hello.html")
            assert rc == 0 and not json.loads(out)["changed"], (rc, out, err)
            rc, out, err = run_cli(env, "--json", "reload")
            assert rc == 0 and json.loads(out)["syntax_ok"], (rc, out, err)
            print("[PASS] CLI sync (.vsarganignore) + promote + diff + pure-/proc reload")

            # 7) CLI ai-schema + stdio MCP JSON-RPC 2.0 handshake
            rc, out, err = run_cli(env, "ai-schema")
            assert rc == 0 and len(json.loads(out)["tools"]) >= 8, (rc, out, err)

            mcp_in = "\n".join([
                json.dumps({"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {"protocolVersion": "2024-11-05"}}),
                json.dumps({"jsonrpc": "2.0", "id": 2, "method": "tools/list", "params": {}}),
                json.dumps({"jsonrpc": "2.0", "id": 3, "method": "tools/call", "params": {"name": "vsargan_status", "arguments": {}}}),
            ]) + "\n"
            p = subprocess.run([sys.executable, CLI, "--mcp-stdio"], input=mcp_in, env=env, capture_output=True, text=True, timeout=15)
            assert p.returncode == 0, p.stderr
            lines = [json.loads(x) for x in p.stdout.strip().splitlines()]
            assert len(lines) == 3
            assert lines[0]["result"]["serverInfo"]["name"] == "vsargan-ai-cli"
            assert any(t["name"] == "vsargan_upload_large" for t in lines[1]["result"]["tools"])
            st_res = json.loads(lines[2]["result"]["content"][0]["text"])
            assert st_res["ok"] and st_res["max_upload_bytes"] == 1073741824, st_res
            assert any(t["name"] == "vsargan_channel" for t in lines[1]["result"]["tools"])
            print("[PASS] ai-schema + stdio MCP JSON-RPC 2.0 bridge")

            # 8) Channel selector (dev / beta / stable) isolated in temp HOME
            ch_env = dict(env, HOME=td)
            for ch in ("dev", "beta", "stable"):
                rc, out, err = run_cli(ch_env, "--json", "channel", ch)
                assert rc == 0 and json.loads(out)["default_channel"] == ch, (rc, out, err)
            rc, out, err = run_cli(ch_env, "channel")
            assert rc == 0 and out.strip() == "stable", (rc, out, err)
            print("[PASS] CLI channel selector (dev / beta / stable)")

            print("\nALL VSARGAN E2E TESTS PASSED!")
        finally:
            httpd.shutdown()
            httpd.server_close()


if __name__ == "__main__":
    main()
