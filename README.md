# argan.fun Updates

Bezpečně sdílitelné zdroje, patche a lokální projekty pro portál **argan.fun**.

## Struktura

### Hry
- **`hry/minion-rush/` — Neon Rush** (`?v=20261226rt3`, `dev` / `beta` / `stable`)
  - Procedurální 3D geometrie, PBR textury, Rayleigh+Mie obloha, GPU částice, WebGL2 RT-Hybrid odrazy + contact AO (auto pro Adreno 640+, Intel Arc, NVIDIA, AMD, Apple GPU), jemný motion blur a 3-way color grading (`CYBER`, `BLADE`, `OUTRUN`, `EMERALD`).
- **`hry/neon-theft/` — Cyber Theft 3D PBR Rework v5.1 + Physics & FPV** (`?v=20261227ct7`, `dev`; `beta` / `stable` zatím `ct5` `?v=20261227ct5`)
  - Dvoumodulový `THREE.WebGLRenderer` wrapper (`cyber-theft-pbr.js` + `cyber-theft-gfx.js`) doplněný o modulární engine (`game-world.js` + `game.js`), PRO gate (`verifyTierAccess()`), mise, 7 zbraní, dotykové ovládání i `ArganScoreAuth` ponechány beze změny.
  - **1st-person (FPV) kamera (`CAM: FPV` / `3RD` / `HIGH`, klávesa `C`):** výchozí pohled z očí s pointer-lock rozhlížením (fallback tažením myší), detailní 3D viewmodel zbraně (kovový závěr, předpažbí, úsťová brzda, holografický kolimátor, zpětný ráz a záblesk, barva/měřítko hlavně podle zbraně), dynamický zaměřovač, a v autě čistý pohled z kokpitu s otáčejícím se volantem a LED palubní deskou (skrytí skla/interiéru/helmy jezdce aktivního vozidla přes `__isFPVCar`).
  - **Opravená fyzika:** 2-iterační circle-vs-AABB kolize (bez zasekávání v rozích), sub-stepped pohyb a úhlový odraz od zdí, profily vozidel (`getVehiclePhysics` — hmotnost, oddělená brzda/zpátečka/odpor, rychlostní stabilita řízení, správný náklon aut ven a motorek dovnitř), orientované stunt rampy se spojitým nájezdem, 2D impulsní srážky aut podle hmotnosti, výškové guardy (`y < 2.2`), AI odhození & tangentní objíždění policie, 3D projektily (opravený sign `mouseAimYaw`, přímý zásah vrtulníku) a správný směr nosu při skoku.
  - **Skutečné loftované & sochařské PBR modely:** zakřivené karoserie `createLoftedBody` + `MeshPhysicalMaterial` clearcoat lak (supercar, muscle, SUV/SWAT, policejní interceptor s polepem `ARGAN PD`, tank, cyber-motorka s nakloněným jezdcem, vrtulník), stylizované postavy, zakřivené labutí pouliční lampy s úzkými kužely, `192` organických stromů, `44` žebrovaných sudů `FLAMMABLE`, `24` garáží `CYBER CUSTOMS`, gyroskopické pickupy, skybridge mosty, 36 Spinnerů a liquid RT-Hybrid odrazy.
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
