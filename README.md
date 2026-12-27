# argan.fun Updates

Bezpečně sdílitelné zdroje, patche a lokální projekty pro portál **argan.fun**.

## Struktura

### Hry
- **`hry/minion-rush/` — Neon Rush** (`?v=20261226rt3`, `dev` / `beta` / `stable`)
  - Procedurální 3D geometrie, PBR textury, Rayleigh+Mie obloha, GPU částice, WebGL2 RT-Hybrid odrazy + contact AO (auto pro Adreno 640+, Intel Arc, NVIDIA, AMD, Apple GPU), jemný motion blur a 3-way color grading (`CYBER`, `BLADE`, `OUTRUN`, `EMERALD`).
- **`hry/neon-theft/` — Cyber Theft 3D Mega Rework v4** (`?v=20261227ct4`, `dev`; `beta` / `stable` zatím v2 `?v=20261226ct2`)
  - Neinvazivní `THREE.WebGLRenderer` wrapper (`cyber-theft-gfx.js`), `game.js` a PRO gate (`verifyTierAccess()`) ponechány beze změny.
  - Blade-Runner 2049 procedurální PBR fasády mrakodrapů (místo duhových čtverců), rohová ocelová žebra, podsvícené markýzy, střešní koruny/antény/majáky, holografické billboardy, vyvýšené skybridge mosty, 36 létajících Spinner vozidel, pátrací světlomety, nasvícený vzdálený mega-skyline, jemné gradient+Fresnel volumetrické kužely lamp, mokrý asfalt s RT-Hybrid odrazy bez PMREM fleků a Rayleigh+Mie obloha + `Cache-Control: no-cache` meta tagy.
- **`hry/subway-surfers/` — Subway Surfers: Argan Metro** (`?v=20261226ss2`, `dev` / `beta` / `stable`)
  - Neinvazivní clean daylight wrapper (`subway-gfx.js`), původní `game.js`, `models.js` a `textures.js` ponechány beze změny.
  - Skyline kotvený na horizont, lesklejší kolejnice a vlhký štěrk, denní Rayleigh+Mie obloha s FBM mraky, sluneční GPU částice, jemný RT-Hybrid + contact AO, jemný motion blur a LUT presety (`CLEAN`, `GOLDEN`, `MORNING`, `SUNSET`).
- **`hry/xonolite/` — Xonolite Mega Rework v4 (Rust + WASM Arena FPS)** (`?v=20261227xn4`, `dev`; `beta` / `stable` zatím v2 `?v=20261227xn2`)
  - Skutečný in-engine WebGL2 shader rework (`xonolite-gfx.js`) interceptující `FS_WORLD`, `FS_SKY` a `FS_FX` (bez zásahu do `FS_HUD` ani `xonolite.wasm`), touch ovládání, pointer-lock i audio ponechány beze změny.
  - Cook-Torrance GGX PBR + tri-planar micro-relief + 16 živých bodových světel + IBL odrazy podlahy, procedurální Rayleigh/Mie sky dome s prstencovým Saturnem a Cassiniho dělením (`Space`), polární září (`Glowplant`) a orbitálním prstencem (`Xon-Dance`), HDR FX + bloom + GPU částice + RT-Hybrid + color grading (`ARENA`, `CYBER`, `SOLAR`, `EMERALD`) + `Cache-Control: no-cache` meta tagy.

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
