# argan.fun Updates

Bezpečně sdílitelné zdroje, patche a lokální projekty pro portál **argan.fun**.

## Struktura

### Hry (nasazené & ověřené v `dev`, `beta`, `stable`)
- **`hry/minion-rush/` — Neon Rush** (`?v=20261226rt3`)
  - Procedurální 3D geometrie, PBR textury, Rayleigh+Mie obloha, GPU částice, WebGL2 RT-Hybrid odrazy + contact AO (auto pro Adreno 640+, Intel Arc, NVIDIA, AMD, Apple GPU), jemný motion blur a 3-way color grading (`CYBER`, `BLADE`, `OUTRUN`, `EMERALD`).
- **`hry/neon-theft/` — Cyber Theft 3D** (`?v=20261226ct2`)
  - Neinvazivní `THREE.WebGLRenderer` wrapper (`cyber-theft-gfx.js`), `game.js` a PRO gate ponechány beze změny.
  - Detaily města (208 budov, 48 ramp), mokrý asfalt / kaluže, Rayleigh+Mie obloha, GPU déšť + burst pool, RT-Hybrid odrazy + contact AO, bloom, jemný motion blur a LUT presety.
- **`hry/subway-surfers/` — Subway Surfers: Argan Metro** (`?v=20261226ss2`)
  - Neinvazivní clean daylight wrapper (`subway-gfx.js`), původní `game.js`, `models.js` a `textures.js` ponechány beze změny.
  - Skyline kotvený na horizont, lesklejší kolejnice a vlhký štěrk, denní Rayleigh+Mie obloha s FBM mraky, sluneční GPU částice, jemný RT-Hybrid + contact AO, jemný motion blur a LUT presety (`CLEAN`, `GOLDEN`, `MORNING`, `SUNSET`).
- **`hry/xonolite/` — Xonolite (Rust + WASM Arena FPS)** (`?v=20261227xn2`, `dev`)
  - Neinvazivní WebGL2 compositor wrapper (`xonolite-gfx.js`), původní `xonolite.wasm`, touch ovládání, pointer-lock i audio ponechány beze změny.
  - Procedurální PBR normal/roughness micro-relief, map-aware Rayleigh+Mie atmosférický scattering (`Xon-Dance`, `Glowplant`, `Space`), GPU částice, WebGL2 RT-Hybrid odrazy podlahy + contact AO (auto na Adreno 640+, Intel Arc, NVIDIA, AMD, Apple GPU), separable bloom a color grading (`ARENA`, `CYBER`, `SOLAR`, `EMERALD`).

### Artefakty & patche
- **`artefakty/aura-gt/app.js`** — opravené načítání a osvětlení AURA GT 3D simulátoru.
- **`patches/`** — patche pro Three.js/síťový přístup u artefaktů, admin bypass, 10GB chunked upload, bezpečnou frontu admin akcí (bez passwordless sudo), a skripty `fix_argan.sh` / `update_argan.sh`.

### Lokální projekty (`local/`)
- **`local/argan-fun/`** — Electron/OpenBSD/Android zdroje (bez `argan.keystore`, `*.apk`, `android/out/` a `node_modules/`).
- **`local/argan-portal-dev/`** — lokální vývojová kopie `index.html`.
- **`local/argan-subway-surfers/`** — původní lokální baseline Subway Surfers (před GFX wrapperem).
- **`local/argan-agy-plugin/`** — Gemini/AGY plugin (živý MCP token nahrazen placeholderem `<YOUR_ARGAN_MCP_TOKEN>` v `mcp_config.example.json` a `gemini-extension.json`).
- **`local/vsargan/`** — VSArgan CLI, rozšíření, branding, testy a serverové šablony (bez `__pycache__/`, `.env` a tajných klíčů).

> Pozn.: Databáze (`argan.db`), `argan.keystore`, živé tokeny, `.env`, build artefakty (`*.apk`, `*.dex`, `*.zip`), `node_modules/` a Nginx konfigurace záměrně nejsou součástí repozitáře.

## Contributors
- **Matěj Vaník** ([@tabletmatejvanik](https://github.com/tabletmatejvanik)) — autor a správce projektu
- **Antigravity (Google DeepMind)** — AI asistent (GFX upgrade, patche, ověřování a dokumentace)
