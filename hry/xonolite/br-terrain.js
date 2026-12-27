// Xonolite Royale — Deterministic Procedural Island, PBR Buildings, Trees, Boulders, Roads & Loot Chests
(function () {
  'use strict';

  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function makeHeightFn(seed) {
    const ox = ((seed * 37) % 1000) * 0.31;
    const oz = ((seed * 91) % 1000) * 0.29;
    const fbm = window.XonoliteBRGFX.fbm;
    return function getHeight(x, z) {
      const r = Math.hypot(x, z);
      const mask = 1 - smoothstep(82, 138, r);
      if (mask <= 0.001) return -4.0;
      const base = fbm((x + ox) * 0.012, (z + oz) * 0.012, 4);
      const ridge = 1 - Math.abs(fbm((x - ox) * 0.019, (z + oz) * 0.019, 3) * 2 - 1);
      // Flatten central Tilted Town plaza cleanly so buildings sit flush with zero terrain clip
      const townFlat = 1 - smoothstep(20, 42, Math.hypot(x + 20, z - 10));
      const northFlat = 1 - smoothstep(10, 26, Math.hypot(x - 16, z + 38));
      let h = -3.8 + mask * (7.5 + base * 16.5 + Math.pow(ridge, 2.2) * 14.0);
      h = h * (1 - townFlat * 0.94) + 8.0 * (townFlat * 0.94);
      h = h * (1 - northFlat * 0.72) + 12.5 * (northFlat * 0.72);
      // Gentle coastal beach slope
      const beach = smoothstep(95, 118, r);
      if (beach > 0 && h > 0.6) h = h * (1 - beach * 0.55) + 0.9 * (beach * 0.55);
      return h;
    };
  }

  function smoothstep(e0, e1, x) {
    const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
    return t * t * (3 - 2 * t);
  }

  function buildIsland(scene, pbr, seed = 2026) {
    const rng = mulberry32(seed);
    const getHeight = makeHeightFn(seed);
    const ISLAND_SIZE = 280, SEGS = 88;
    const terrainGeo = new THREE.PlaneGeometry(ISLAND_SIZE, ISLAND_SIZE, SEGS, SEGS);
    terrainGeo.rotateX(-Math.PI * 0.5);

    const pos = terrainGeo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const cSand = new THREE.Color(0xdfca8f);
    const cGrass = new THREE.Color(0x4ca64a);
    const cLush = new THREE.Color(0x2f7e38);
    const cDirt = new THREE.Color(0x8e724e);
    const cRock = new THREE.Color(0x6c727f);
    const cSnow = new THREE.Color(0xdce6f0);
    const tmp = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i);
      const y = getHeight(x, z);
      pos.setY(i, y);
    }
    terrainGeo.computeVertexNormals();
    const norm = terrainGeo.attributes.normal;

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      const slope = 1 - Math.max(0, norm.getY(i));
      const dTown = Math.hypot(x + 22, z - 8);
      if (y < 1.8) tmp.copy(cSand);
      else if (dTown < 20) tmp.copy(cDirt).lerp(cRock, 0.25);
      else if (y < 13.5) tmp.copy(cGrass).lerp(cLush, smoothstep(5, 13, y) * 0.55);
      else if (y < 21.5) tmp.copy(cLush).lerp(cRock, smoothstep(13.5, 20.5, y));
      else tmp.copy(cRock).lerp(cSnow, smoothstep(21.5, 27, y));
      if (slope > 0.20) tmp.lerp(cRock, smoothstep(0.20, 0.45, slope));
      colors[i * 3] = tmp.r; colors[i * 3 + 1] = tmp.g; colors[i * 3 + 2] = tmp.b;
    }
    terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const terrainMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: pbr.terrainTex.map, normalMap: pbr.terrainTex.normalMap, roughnessMap: pbr.terrainTex.roughnessMap,
      normalScale: new THREE.Vector2(0.75, 0.75), roughness: 0.90, metalness: 0.02
    });
    const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
    terrainMesh.receiveShadow = true;
    scene.add(terrainMesh);

    const worldGroup = new THREE.Group();
    scene.add(worldGroup);

    const colliders = []; // { x, y, z, hw, hh, hd, isRamp, dir, hp, maxHp, matType, mesh, isBuild }
    const props = [];     // harvestable trees, rocks, crates { x, y, z, r, hp, maxHp, matType, amount, mesh, alive }
    const chests = [];    // { id, x, y, z, opened, mesh, lid, beam }

    // Shared PBR building materials
    const matWood = new THREE.MeshStandardMaterial({ map: pbr.wood.map, normalMap: pbr.wood.normalMap, roughnessMap: pbr.wood.roughnessMap, roughness: 0.78, metalness: 0.05 });
    const matBrick = new THREE.MeshStandardMaterial({ map: pbr.brick.map, normalMap: pbr.brick.normalMap, roughnessMap: pbr.brick.roughnessMap, roughness: 0.84, metalness: 0.04 });
    const matMetal = new THREE.MeshStandardMaterial({ map: pbr.metal.map, normalMap: pbr.metal.normalMap, roughnessMap: pbr.metal.roughnessMap, roughness: 0.36, metalness: 0.78 });
    const matRoof = new THREE.MeshStandardMaterial({ map: pbr.roof.map, normalMap: pbr.roof.normalMap, roughness: 0.82, metalness: 0.05 });
    const matPlaster = new THREE.MeshStandardMaterial({ map: pbr.plaster.map, normalMap: pbr.plaster.normalMap, roughness: 0.86, metalness: 0.02 });
    const matRock = new THREE.MeshStandardMaterial({ map: pbr.rock.map, normalMap: pbr.rock.normalMap, roughness: 0.88, metalness: 0.04 });
    const matTrunk = new THREE.MeshStandardMaterial({ color: 0x5c3c24, roughness: 0.92, metalness: 0.0 });
    const leafMats = [0x2d8a3f, 0x3b9d4c, 0x226e32].map(c => new THREE.MeshStandardMaterial({ color: c, roughness: 0.78, metalness: 0.02 }));
    const matGold = new THREE.MeshStandardMaterial({ color: 0xfbbf24, emissive: 0xb45309, emissiveIntensity: 0.45, metalness: 0.88, roughness: 0.22 });
    const matChestBeam = new THREE.MeshBasicMaterial({ color: 0xfde047, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide });

    function addBoxCol(cx, cy, cz, w, h, d, mesh, opts = {}) {
      const col = {
        x: cx, y: cy, z: cz, hw: w * 0.5, hh: h * 0.5, hd: d * 0.5,
        mesh, hp: opts.hp || 9999, maxHp: opts.hp || 9999,
        matType: opts.matType || 'wood', destructible: Boolean(opts.destructible),
        isBuild: Boolean(opts.isBuild), alive: true
      };
      colliders.push(col);
      return col;
    }

    function addChest(cx, cy, cz) {
      const g = new THREE.Group();
      const base = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.52, 0.76), matGold);
      base.position.y = 0.26; base.castShadow = true;
      const trim = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.10, 0.82), matWood);
      trim.position.y = 0.52;
      const lid = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.30, 0.78), matGold);
      lid.position.set(0, 0.68, -0.36);
      const latch = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.22, 0.08), matMetal);
      latch.position.set(0, 0.50, 0.40);
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.52, 5.5, 10, 1, true), matChestBeam);
      beam.position.y = 3.1;
      g.add(base, trim, lid, latch, beam);
      g.position.set(cx, cy, cz);
      worldGroup.add(g);
      chests.push({ id: chests.length, x: cx, y: cy, z: cz, opened: false, mesh: g, lid, beam });
    }

    function buildHouse(cx, cz, w, d, floors, wallMat, rotY = 0) {
      const g = new THREE.Group();
      const gy = Math.max(0.8, getHeight(cx, cz));
      const fh = 3.6;
      const totalH = floors * fh;
      // Foundation plinth matching uneven terrain
      const plinth = new THREE.Mesh(new THREE.BoxGeometry(w + 0.6, 5.2, d + 0.6), matRock);
      plinth.position.y = -2.5; plinth.receiveShadow = true;
      g.add(plinth);
      const floorSlab = new THREE.Mesh(new THREE.BoxGeometry(w, 0.25, d), matWood);
      floorSlab.position.y = 0.12; floorSlab.receiveShadow = true;
      g.add(floorSlab);

      const t = 0.38;
      // Back, Left, Right walls + Front split with doorway opening!
      const wallDefs = [
        [0, totalH * 0.5, -d * 0.5, w, totalH, t],
        [-w * 0.5, totalH * 0.5, 0, t, totalH, d],
        [w * 0.5, totalH * 0.5, 0, t, totalH, d],
        [-w * 0.30, totalH * 0.5, d * 0.5, w * 0.40, totalH, t],
        [w * 0.30, totalH * 0.5, d * 0.5, w * 0.40, totalH, t],
        [0, fh - 0.6, d * 0.5, w * 0.22, 1.2, t]
      ];
      g.position.set(cx, gy, cz);
      g.rotation.y = rotY;
      worldGroup.add(g);

      const cos = Math.cos(rotY), sin = Math.sin(rotY);
      const toW = (lx, ly, lz) => [cx + lx * cos + lz * sin, gy + ly, cz - lx * sin + lz * cos];

      for (const [lx, ly, lz, bw, bh, bd] of wallDefs) {
        const m = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), wallMat);
        m.position.set(lx, ly, lz); m.castShadow = true; m.receiveShadow = true;
        g.add(m);
        const [wx, wy, wz] = toW(lx, ly, lz);
        const rot90 = Math.abs(Math.sin(rotY)) > 0.7;
        addBoxCol(wx, wy, wz, rot90 ? bd : bw, bh, rot90 ? bw : bd, m, { hp: 220, matType: wallMat === matBrick ? 'brick' : 'wood', destructible: true });
      }
      // Interior upper floor + roof ridge
      const roof = new THREE.Mesh(new THREE.ConeGeometry(Math.max(w, d) * 0.78, 2.8, 4), matRoof);
      roof.position.y = totalH + 1.38; roof.rotation.y = Math.PI * 0.25; roof.scale.set(w / Math.max(w, d), 1, d / Math.max(w, d));
      roof.castShadow = true; roof.receiveShadow = true;
      g.add(roof);
      // Warm glowing window frames
      const winMat = new THREE.MeshBasicMaterial({ color: 0xfef3c7 });
      for (const sx of [-w * 0.28, w * 0.28]) {
        const win = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.0, 0.14), winMat);
        win.position.set(sx, 2.1, -d * 0.5 - 0.18); g.add(win);
      }
      // Floor collider
      addBoxCol(cx, gy + 0.02, cz, w + 0.2, 0.45, d + 0.2, floorSlab, { hp: 9999 });
      // Place guaranteed Loot Chest inside house!
      const [chX, chY, chZ] = toW((rng() - 0.5) * (w - 3.2), 0.24, -d * 0.25);
      addChest(chX, chY, chZ);
    }

    function buildWatchtower(cx, cz) {
      const gy = Math.max(1.2, getHeight(cx, cz));
      const g = new THREE.Group();
      g.position.set(cx, gy, cz);
      worldGroup.add(g);
      const h = 11.5;
      for (const [lx, lz] of [[-2.1, -2.1], [2.1, -2.1], [-2.1, 2.1], [2.1, 2.1]]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.45, h + 3.0, 0.45), matMetal);
        leg.position.set(lx, h * 0.5 - 1.2, lz); leg.castShadow = true; g.add(leg);
        addBoxCol(cx + lx, gy + h * 0.5, cz + lz, 0.55, h, 0.55, leg, { hp: 400, matType: 'metal', destructible: true });
      }
      const deck = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.36, 5.6), matWood);
      deck.position.y = h - 2.2; deck.castShadow = true; deck.receiveShadow = true; g.add(deck);
      addBoxCol(cx, gy + h - 2.2, cz, 5.6, 0.4, 5.6, deck, { hp: 9999 });
      const roof = new THREE.Mesh(new THREE.BoxGeometry(6.2, 0.4, 6.2), matMetal);
      roof.position.y = h + 1.2; roof.castShadow = true; g.add(roof);
      // Corner railings
      for (const [lx, lz, rw, rd] of [[0, -2.6, 5.4, 0.22], [0, 2.6, 5.4, 0.22], [-2.6, 0, 0.22, 5.4], [2.6, 0, 0.22, 5.4]]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(rw, 1.0, rd), matMetal);
        rail.position.set(lx, h - 1.5, lz); g.add(rail);
      }
      addChest(cx, gy + h - 2.0, cz);
    }

    function buildWarehouse(cx, cz) {
      const gy = Math.max(0.8, getHeight(cx, cz));
      const g = new THREE.Group(); g.position.set(cx, gy, cz); worldGroup.add(g);
      const w = 13, d = 9.5, h = 5.4;
      const plinth = new THREE.Mesh(new THREE.BoxGeometry(w + 0.6, 4.5, d + 0.6), matRock);
      plinth.position.y = -2.1; plinth.receiveShadow = true; g.add(plinth);
      const floor = new THREE.Mesh(new THREE.BoxGeometry(w, 0.24, d), matMetal);
      floor.position.y = 0.12; floor.receiveShadow = true; g.add(floor);
      addBoxCol(cx, gy - 0.1, cz, w, 0.45, d, floor, { hp: 9999 });
      const walls = [
        [0, h * 0.5, -d * 0.5, w, h, 0.4],
        [-w * 0.5, h * 0.5, 0, 0.4, h, d],
        [w * 0.5, h * 0.5, 0, 0.4, h, d],
        [-w * 0.35, h * 0.5, d * 0.5, w * 0.30, h, 0.4],
        [w * 0.35, h * 0.5, d * 0.5, w * 0.30, h, 0.4]
      ];
      for (const [lx, ly, lz, bw, bh, bd] of walls) {
        const m = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), matMetal);
        m.position.set(lx, ly, lz); m.castShadow = true; m.receiveShadow = true; g.add(m);
        addBoxCol(cx + lx, gy + ly, cz + lz, bw, bh, bd, m, { hp: 320, matType: 'metal', destructible: true });
      }
      const roof = new THREE.Mesh(new THREE.BoxGeometry(w + 0.8, 0.42, d + 0.8), matMetal);
      roof.position.y = h + 0.2; roof.castShadow = true; roof.receiveShadow = true; g.add(roof);
      addBoxCol(cx, gy + h + 0.2, cz, w + 0.6, 0.5, d + 0.6, roof, { hp: 9999 });
      addChest(cx - 3.6, gy + 0.24, cz - 2.6);
      addChest(cx + 3.6, gy + 0.24, cz - 2.6);
    }

    // Populate Named POIs!
    // 1. Tilted Pines (west-central village)
    buildHouse(-28, 2, 9.2, 8.2, 1, matBrick, 0);
    buildHouse(-13, 1, 8.6, 8.2, 1, matPlaster, -Math.PI * 0.5);
    buildHouse(-27, 17, 9.6, 8.4, 2, matWood, Math.PI);
    buildWarehouse(-10, 18);
    // 2. Neon Citadel (north ridge)
    buildWatchtower(16, -38);
    buildHouse(28, -32, 8.4, 7.6, 1, matBrick, -Math.PI * 0.5);
    // 3. Coastal Pier Hut (south-east beach)
    buildHouse(32, 42, 8.0, 7.2, 1, matWood, Math.PI * 0.25);
    buildWatchtower(-44, -36);
    buildWarehouse(44, -6);

    // Extra field loot chests on hills & scenic spots
    for (let i = 0; i < 6; i++) {
      const a = rng() * Math.PI * 2, r = 24 + rng() * 58;
      const cx = Math.cos(a) * r, cz = Math.sin(a) * r;
      const cy = getHeight(cx, cz);
      if (cy > 2.2) addChest(cx, cy + 0.04, cz);
    }

    // Organic Harvestable Pine & Oak Trees (+Wood)
    const trunkGeo = new THREE.CylinderGeometry(0.24, 0.42, 4.0, 7);
    const cone1 = new THREE.ConeGeometry(2.6, 4.2, 7);
    const cone2 = new THREE.ConeGeometry(2.0, 3.6, 7);
    const cone3 = new THREE.ConeGeometry(1.3, 2.8, 7);
    const occupied = [[-20, 10, 26], [16, -38, 12], [28, -32, 9], [32, 42, 10], [-44, -36, 9], [44, -6, 12]];
    let treesPlaced = 0;
    for (let tries = 0; tries < 420 && treesPlaced < 96; tries++) {
      const a = rng() * Math.PI * 2, r = 8 + Math.sqrt(rng()) * 94;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      const y = getHeight(x, z);
      if (y < 2.2 || y > 22) continue;
      if (occupied.some(([ox, oz, rad]) => Math.hypot(x - ox, z - oz) < rad)) continue;
      const g = new THREE.Group();
      const s = 0.85 + rng() * 0.45;
      const trunk = new THREE.Mesh(trunkGeo, matTrunk); trunk.position.y = 2.0; trunk.castShadow = true;
      const lm = leafMats[treesPlaced % leafMats.length];
      const c1 = new THREE.Mesh(cone1, lm); c1.position.y = 4.2; c1.castShadow = true;
      const c2 = new THREE.Mesh(cone2, lm); c2.position.y = 6.2; c2.castShadow = true;
      const c3 = new THREE.Mesh(cone3, lm); c3.position.y = 7.9; c3.castShadow = true;
      g.add(trunk, c1, c2, c3);
      g.position.set(x, y - 0.15, z); g.scale.setScalar(s); g.rotation.y = rng() * Math.PI * 2;
      worldGroup.add(g);
      props.push({ x, y, z, r: 1.0 * s, hp: 100, maxHp: 100, matType: 'wood', amount: 30, mesh: g, alive: true });
      treesPlaced++;
    }

    // Harvestable Granite Boulders (+Brick)
    const rockGeo = new THREE.DodecahedronGeometry(1.45, 0);
    let rocksPlaced = 0;
    for (let tries = 0; tries < 180 && rocksPlaced < 42; tries++) {
      const a = rng() * Math.PI * 2, r = 10 + Math.sqrt(rng()) * 94;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      const y = getHeight(x, z);
      if (y < 1.5 || y > 24) continue;
      if (occupied.some(([ox, oz, rad]) => Math.hypot(x - ox, z - oz) < rad)) continue;
      const m = new THREE.Mesh(rockGeo, matRock);
      const s = 0.75 + rng() * 0.95;
      m.position.set(x, y + 0.55 * s, z); m.scale.set(s * 1.15, s * 0.85, s);
      m.rotation.set(rng() * 0.5, rng() * 6.28, rng() * 0.5); m.castShadow = true; m.receiveShadow = true;
      worldGroup.add(m);
      props.push({ x, y, z, r: 1.45 * s, hp: 130, maxHp: 130, matType: 'brick', amount: 28, mesh: m, alive: true });
      rocksPlaced++;
    }

    // Harvestable Scrap Metal Crates / Supply Barrels (+Metal)
    const crateGeo = new THREE.BoxGeometry(1.5, 1.4, 1.5);
    for (let i = 0; i < 24; i++) {
      const a = rng() * Math.PI * 2, r = 12 + rng() * 76;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      const y = getHeight(x, z);
      if (y < 2.2) continue;
      if (occupied.some(([ox, oz, rad]) => Math.hypot(x - ox, z - oz) < rad * 0.8)) continue;
      const m = new THREE.Mesh(crateGeo, matMetal);
      m.position.set(x, y + 0.65, z); m.rotation.y = rng() * 6.28; m.castShadow = true; m.receiveShadow = true;
      worldGroup.add(m);
      props.push({ x, y, z, r: 1.0, hp: 110, maxHp: 110, matType: 'metal', amount: 26, mesh: m, alive: true });
    }

    // Pre-bake 128×128 minimap terrain image
    const mini = document.createElement('canvas'); mini.width = mini.height = 128;
    const mctx = mini.getContext('2d'), mimg = mctx.createImageData(128, 128);
    for (let py = 0; py < 128; py++) for (let px = 0; px < 128; px++) {
      const wx = (px / 127 - 0.5) * ISLAND_SIZE;
      const wz = (py / 127 - 0.5) * ISLAND_SIZE;
      const h = getHeight(wx, wz);
      const i = (py * 128 + px) * 4;
      if (h < 0.0) { mimg.data[i]=14; mimg.data[i+1]=82; mimg.data[i+2]=128; }
      else if (h < 1.8) { mimg.data[i]=216; mimg.data[i+1]=196; mimg.data[i+2]=134; }
      else if (Math.hypot(wx + 22, wz - 8) < 20) { mimg.data[i]=132; mimg.data[i+1]=120; mimg.data[i+2]=106; }
      else if (h < 14) { mimg.data[i]=68; mimg.data[i+1]=148; mimg.data[i+2]=68; }
      else if (h < 22) { mimg.data[i]=112; mimg.data[i+1]=118; mimg.data[i+2]=128; }
      else { mimg.data[i]=215; mimg.data[i+1]=225; mimg.data[i+2]=235; }
      mimg.data[i+3] = 255;
    }
    mctx.putImageData(mimg, 0, 0);

    return {
      ISLAND_SIZE, getHeight, terrainMesh, worldGroup, colliders, props, chests,
      mats: { wood: matWood, brick: matBrick, metal: matMetal },
      minimapCanvas: mini,
      counts: { trees: treesPlaced, rocks: rocksPlaced, chests: chests.length, buildings: 9 }
    };
  }

  window.XonoliteBRTerrain = { mulberry32, buildIsland };
})();
