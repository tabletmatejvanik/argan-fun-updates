---
name: argan-dev-ops
description: >-
  Use this skill when verifying arga(n) DEV endpoints, pushing or promoting files across
  dev/beta/stable via MCP, reloading Gunicorn, or running headless Firefox checks on /dev/.
---

# Argan DEV Ops Runbook

1. Use MCP tools (`argan_list_files`, `argan_read_file`, `argan_push_file`, `argan_promote_file`, `argan_push_game`, `argan_reload_backend`) for safe channel-scoped operations.
2. Syntax-check backend changes (`python3 -m py_compile /projekty/argan/backend/app.py`) and DEV JS files with `gjs`.
3. Gracefully reload Gunicorn master (`kill -HUP <master_pid>` or `argan_reload_backend`).
4. Verify `.wasm` MIME type (`application/wasm`) and channel isolation.
