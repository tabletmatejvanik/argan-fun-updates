# argan.fun Updates (2026-12)

Aktualizované soubory a patche z portálu **argan.fun** (vše nasazené a ověřené napříč `dev`, `beta` a `stable`).

## Obsah

### Hry (GFX upgrade)
- **`hry/minion-rush/` — Neon Rush** (`?v=20261226rt3`)
  - Procedurální 3D geometrie, PBR textury, Rayleigh+Mie obloha, GPU částice, WebGL2 RT-Hybrid odrazy + contact AO (auto pro Adreno 640+, Intel Arc, NVIDIA, AMD, Apple GPU), jemný motion blur a 3-way color grading (`CYBER`, `BLADE`, `OUTRUN`, `EMERALD`).
- **`hry/neon-theft/` — Cyber Theft 3D** (`?v=20261226ct2`)
  - Neinvazivní `THREE.WebGLRenderer` wrapper (`cyber-theft-gfx.js`), `game.js` a PRO gate ponechány beze změny.
  - Detaily města (208 budov, 48 ramp), mokrý asfalt / kaluže, Rayleigh+Mie obloha, GPU déšť + burst pool, RT-Hybrid odrazy + contact AO, bloom, jemný motion blur a LUT presety.
- **`hry/subway-surfers/` — Subway Surfers: Argan Metro** (`?v=20261226ss2`)
  - Neinvazivní clean daylight wrapper (`subway-gfx.js`), původní `game.js`, `models.js` a `textures.js` ponechány beze změny.
  - Skyline kotvený na horizont, lesklejší kolejnice a vlhký štěrk, denní Rayleigh+Mie obloha s FBM mraky, sluneční GPU částice, jemný RT-Hybrid + contact AO, jemný motion blur a LUT presety (`CLEAN`, `GOLDEN`, `MORNING`, `SUNSET`).

### Artefakty & patche
- **`artefakty/aura-gt/app.js`** — opravené načítání a osvětlení AURA GT 3D simulátoru.
- **`patches/`** — nasazovací patche pro Three.js/síťový přístup u artefaktů, admin bypass, 10GB chunked upload a bezpečnou frontu admin akcí (bez passwordless sudo).

> Pozn.: Databáze (`argan.db`), Nginx konfigurace, tajné klíče ani herní buildy/asset packy nejsou součástí tohoto repozitáře.
