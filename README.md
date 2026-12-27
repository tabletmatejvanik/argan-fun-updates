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
- **`hry/voxotron/` — Voxotron: Fast Tunnel PBR Rework v2 + Physics & FPV** (`?v=20261227vx1`, `dev`; `beta` / `stable` zatím původní verze)
  - Nový shader/PBR modul (`voxotron-gfx.js`) + upravený `index.html` s `Cache-Control: no-cache`, dotykovým ovládáním a beze změny `AudioEngine` / `ArganSDK.submitScore` / `info.json`.
  - **PBR & RT-Hybrid:** procedurální kartáčované kovové tunelové panely s normal/roughness mapami, pancéřované X-bloky (`solid`), zářící oranžové hazard bloky (`destruct`), lesklé krystaly s prstencem, PMREM `envMap`, rotující hyperspace portál na konci tunelu, GPU částice (stopy trysek, výbuchy, jiskry), selektivní bloom, jemný motion blur, WebGL2 RT-Hybrid odrazy stěn tunelu (auto pro Adreno 640+, Intel Arc, NVIDIA, AMD, Apple GPU) a ACES 3-way LUT (`CYBER`, `BLADE`, `OUTRUN`, `EMERALD`).
  - **FPV kokpit & kamera (`C` / `CAM: FPV` -> `3RD` -> `HIGH`):** výchozí pohled z kokpitu se 2 křídelními plazmovými kanóny (zpětný ráz a záblesk), nízkou palubkou, ostrým zaměřovačem a oblouky rychlosti; v `3RD`/`HIGH` celá sochařská stíhačka (`ExtrudeGeometry` křídla, `MeshPhysicalMaterial` clearcoat lak, skleněná kabina, dvojité iontové trysky).
  - **Opravená fyzika:** `camera.up` zarovnaný radiálně ke středu tunelu (žádné kroucení obrazu při 360° průletu), `Math.exp` nezávislé tlumení řízení/rychlosti/náklonu, **swept Z-segment + cylindrické kolize** (bez tunelování střel ani lodi při 100+ m/s), odraz střel od pevných bloků s kovovými jiskrami, zpětný náraz (`radialKnock`) s červeným hit vinětováním a čištění kláves při `blur`/`endGame`.
- **`hry/xonolite/` — Xonolite Mega Rework v4 + Xonolite Royale br3** (`?v=20261227xn4` Arena na `dev`/`beta`/`stable`; **Royale `?v=20261227br3` pouze na `dev`**)
  - **Classic Arena (Rust + WASM):** skutečný in-engine WebGL2 shader rework (`xonolite-gfx.js`) interceptující `FS_WORLD`, `FS_SKY` a `FS_FX` (bez zásahu do `FS_HUD` ani `xonolite.wasm`), touch ovládání, pointer-lock i audio ponechány beze změny; `index.html` navíc obsahuje rozcestník pro spuštění Battle Royale (Single / Multiplayer P2P).
  - **Xonolite Royale `br3` (`br.html`, `br-gfx.js`, `br-terrain.js`, `br-net.js`, `br-game.js`):** 100% client-side Fortnite-like 3D Battle Royale postavené na Three.js r160:
    - **Single Player vs Multiplayer (P2P WebRTC):** 15 chytrých AI botů (hlídka k zóně, přestřelky i mezi sebou, defenzivní stavění zdí, drop lootu) + PeerJS room-code P2P multiplayer (`XONXXXX`) bez zásahu do backendu (s graceful fallbackem).
    - **Reálné PBR + Sobel Normal / AO / Metalness mapy (`br-gfx.js`):** 11 dlaždicovatelných `tileFbm` PBR sad (`256×256` s `aoMap.channel = 0`, Sobel 3×3 `normalMap`, `roughnessMap` a `metalnessMap`) — terén, přírodní cedrová prkna se suky a hřebíky, mechem porostlé cihly, nýtovaný ocelový plech se rzí a kulatými nýty, šindele, žula, omítka, mokrý asfalt s loužemi, kůra stromů, jehličí a skleněná fasáda mrakodrapů (`clearcoat`).
    - **3D FBM Noise & `InstancedMesh` příroda/město (`br-terrain.js`):** deterministický ostrov (`280m × 280m`, `120×120` segmentů s micro-noise), **`300` organických stromů bez kuželů** (`220` alpských borovic s větvovými trsy + `80` listnatých dubů, zahnuté kmeny s kořenovým náběhem a vertex AO), **`88`** vrstevnatých ostrých balvanů, **`175`** keřů (vyloučeny z interiérů budov), **`48`** kovových beden, **`594`** trsů trávy, chodníkové obrubníky, komíny, **`8`** pouličních lamp, **`12`** budov včetně **3 skleněných mrakodrapů v Citadel City** a **`19`** loot truhel.
    - **Realistický taktický hrdina (`br-game.js`):** kloubový model vojáka (boty s podrážkou, chrániče kolen a loktů, taktická vesta se zásobníky, pásek s pouzdry, ramenní chrániče, batoh se spacákem, anténou a LED pruhem, Ops-Core helma s NVG držákem a sluchátky, zrcadlové brýle `clearcoat`, vícedílná puška a animace běhu/dýchání).
    - **Ray Tracing SSR + Contact AO + Dual GPU Particles:** WebGL2 SSR ray-marched odrazy (oceán + mokrý asfalt + kov/sklo, auto pro Adreno 640+, Intel Arc, NVIDIA, AMD, Apple GPU), screen-space Contact AO, **dvojvrstvé GPU částice** (`1 200` stálých ambientních + `1 400` burst částic), stavění zdí/ramp/podlah/střech (`Q`/`Z`/`X`/`V`/`G`/`R`), slab ray-AABB destrukce zdí, 5-fázová bouře, minimapa, `3RD`/`FPV` (`C`), 3-way LUT (`DAYLIGHT`, `GOLDEN`, `STORM`, `CYBER`) a `ArganScoreAuth`.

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
