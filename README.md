# argan.fun Updates

Bezpečně sdílitelné zdroje, patche a lokální projekty pro portál **argan.fun**.

## Struktura

### Hry
- **`hry/minion-rush/` — Neon Rush** (`?v=20261226rt3`, `dev` / `beta` / `stable`)
  - Procedurální 3D geometrie, PBR textury, Rayleigh+Mie obloha, GPU částice, WebGL2 RT-Hybrid odrazy + contact AO (auto pro Adreno 640+, Intel Arc, NVIDIA, AMD, Apple GPU), jemný motion blur a 3-way color grading (`CYBER`, `BLADE`, `OUTRUN`, `EMERALD`).
- **`hry/neon-theft/` — Cyber Theft 3D PBR Rework v5.1** (`?v=20261227ct6`, `dev`; `beta` / `stable` zatím `ct5` `?v=20261227ct5`)
  - Neinvazivní dvoumodulový `THREE.WebGLRenderer` wrapper (`cyber-theft-pbr.js` + `cyber-theft-gfx.js`), `game.js` a PRO gate (`verifyTierAccess()`) ponechány beze změny.
  - **Skutečné loftované & sochařské PBR modely:** zakřivené karoserie `createLoftedBody` + `MeshPhysicalMaterial` clearcoat lak (supercar s karbonovým aero/křídlem/4 výfuky, muscle s chromovým blowerem a 4× halo LED, SUV/SWAT s bullbarem/maskou/mlhovkami, policejní interceptor s polepem `ARGAN PD` a LED rampou, tank s žebrovanou hlavní, cyber-motorka s nakloněným jezdcem, policejní vrtulník se 4-listým rotorem), stylizované postavy (tapered bunda, taktická vesta, zahnutý vizor, puška) — všech `67` vozidel a `76` postav.
  - **PBR město & rekvizity:** zakřivené labutí pouliční lampy (`TubeGeometry`) s doladěnými úzkými kužely, `192` organických vícevrstvých stromů, `44` žebrovaných sudů `FLAMMABLE`, `24` průmyslových garáží `CYBER CUSTOMS`, gyroskopické pickupy, střešní větráky/satelity/nádrže, semafory, kiosky, sloupky, skybridge mosty, 36 létajících Spinnerů a liquid RT-Hybrid odrazy.
- **`hry/subway-surfers/` — Subway Surfers: Argan Metro** (`?v=20261226ss2`, `dev` / `beta` / `stable`)
  - Neinvazivní clean daylight wrapper (`subway-gfx.js`), původní `game.js`, `models.js` a `textures.js` ponechány beze změny.
  - Skyline kotvený na horizont, lesklejší kolejnice a vlhký štěrk, denní Rayleigh+Mie obloha s FBM mraky, sluneční GPU částice, jemný RT-Hybrid + contact AO, jemný motion blur a LUT presety (`CLEAN`, `GOLDEN`, `MORNING`, `SUNSET`).
- **`hry/xonolite/` — Xonolite Mega Rework v4 (Rust + WASM Arena FPS)** (`?v=20261227xn4`, `dev` / `beta` / `stable`)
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
