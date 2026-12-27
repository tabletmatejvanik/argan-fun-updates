# Argan DEV Workspace Rules (AGY / Gemini Plugin)

- **DEV Channel Scope:** When developing or testing new portal features, edit `/projekty/argan/frontend/dev/` only unless explicitly asked to promote to `beta` or `stable`.
- **100% Client-Side Execution:** All code runners (`argan-client-exec.js`) and game runtimes (`argan-lang-runtime.js`, `argan-rust-runtime.js`) execute client-side in the browser. Supported runtimes: `wasm`, `rust-wasm`, `python-pyodide`, `c-wasm`, `cpp-wasm`, `java-wasm`, `exe-wasm`, and `html5`.
- **Argan SDK:** Use `/dev/js/argan-sdk.js` (`window.ArganSDK`) for auth, scores (`/api/score`), cloud saves (`/api/progress`), audio, and input.
- **Cache-Busting:** Bump `?v=...` query params on `.js` and `.wasm` assets after edits.
- **Safety:** Never modify `/etc/nginx`, Nextcloud, or existing `argan.db` user/score records.
- **Git Push Before Changes:** Before modifying `argan.fun` files, commit and `git push` the current safe state in `/home/mates/Projekty/argan-fun-updates` (`origin/main`), and push again after verified edits. Never commit live secrets (`argan_mcp_*` tokens, `*.keystore`, `.env*`, `*.db`, `*.apk`, `*.zip`, `mcp_config.json`) — always scan first.
- **No Passwordless Sudo:** Never create or recommend `NOPASSWD` sudoers entries for MCP; use channel-scoped MCP tools or explicit human-approved actions only.
- **Non-Invasive Game GFX Upgrades:** When upgrading visuals of existing games, prefer a standalone `*-gfx.js` wrapper around `THREE.WebGLRenderer` so `game.js`, models, textures, `info.json`, `nahled.svg`, and PRO tier checks stay untouched.
