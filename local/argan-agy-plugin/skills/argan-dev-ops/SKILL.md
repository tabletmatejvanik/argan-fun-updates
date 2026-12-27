---
name: argan-dev-ops
description: >-
  Use this skill when verifying arga(n) DEV endpoints, pushing or promoting files across
  dev/beta/stable via MCP, reloading Gunicorn, or running headless Firefox checks on /dev/.
---

# Argan DEV Ops Runbook

1. **Before edits:** Ensure `/home/mates/Projekty/argan-fun-updates` is cleanly committed and pushed to `origin/main` (never commit secrets or keystores).
2. **Remote MCP file ops:** `argan_push_game` requires a remote `source_dir`; use `argan_push_file` for UTF-8 uploads and `argan_promote_file` for `dev → beta` / `dev → stable`. Run `node --check` on JS files before pushing and `python3 -m py_compile` on backend Python changes.
3. **Reload & verify:** Gracefully reload Gunicorn (`argan_reload_backend` or `kill -HUP <master_pid>`). Verify `.wasm` MIME type (`application/wasm`) and live `HTTP 200` + `?v=...` cache-busters across promoted channels.
4. **Three.js GFX wrapper pitfalls:**
   - **r128 (`../../js/three.min.js`):** `WebGLRenderTarget` stores display/sRGB values directly — do **not** apply `pow(col, vec3(1.0/2.2))` in the post composite pass (causes washout).
   - **r15x (`./vendor/three.min.js`):** `WebGLRenderTarget` stores linear RGB (apply single `pow(col, vec3(1.0/2.2))`), and `this.render` is an own property set in the constructor — wrap `THREE.WebGLRenderer` (preserving `prototype` & `Object.setPrototypeOf`) rather than mutating `.prototype.render`.
   - Anchor horizon/skyline helper groups to `camera.position.z` and keep PMREM `sigmaRadians <= 0.036` to avoid clipping warnings.
5. **Headless Chromium verification:** Launch `/usr/bin/chromium` via Playwright with `["--use-gl=angle","--use-angle=swiftshader","--enable-webgl","--ignore-gpu-blocklist","--no-sandbox","--disable-dev-shm-usage"]`, `ignore_https_errors=True`, `wait_until="domcontentloaded"`, and `.dispatch_event("click")` (avoids cookie-banner interception). SwiftShader reports `isSoftware: true`, so force `RT: ON` during tests.
