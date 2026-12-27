# Argan DEV Workspace Rules (AGY / Gemini Plugin)

- **DEV Channel Scope:** When developing or testing new portal features, edit `/projekty/argan/frontend/dev/` only unless explicitly asked to promote to `beta` or `stable`.
- **100% Client-Side Execution:** All code runners (`argan-client-exec.js`) and game runtimes (`argan-lang-runtime.js`, `argan-rust-runtime.js`) execute client-side in the browser. Supported runtimes: `wasm`, `rust-wasm`, `python-pyodide`, `c-wasm`, `cpp-wasm`, `java-wasm`, `exe-wasm`, and `html5`.
- **Argan SDK:** Use `/dev/js/argan-sdk.js` (`window.ArganSDK`) for auth, scores (`/api/score`), cloud saves (`/api/progress`), audio, and input.
- **Cache-Busting:** Bump `?v=...` query params on `.js` and `.wasm` assets after edits.
- **Safety:** Never modify `/etc/nginx`, Nextcloud, or existing `argan.db` user/score records.
