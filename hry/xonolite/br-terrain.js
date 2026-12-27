// Xonolite Royale br2 — Deterministic Procedural Island, Real PBR+AO Buildings, City District & Massive InstancedMesh Forest/Grass/Props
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

  function smoothstep(e0, e1, x) {
    const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
    return t * t * (3 - 2 * t);
  }

  function makeHeightFn(seed) {
    const ox = ((seed * 37) % 1000) * 0.31;
    const oz = ((seed * 91) % 1000) * 0.29;
    const fbm = window.XonoliteBRGFX.fbm;
    return function getHeight(x, z) {
      const r = Math.hypot(x, z);
      const mask = 1 - smoothstep(84, 140, r);
      if (mask <= 0.001) return -4.0;
      const base = fbm((x + ox) * 0.012, (z + oz) * 0.012, 4);
      const ridge = 1 - Math.abs(fbm((x - ox) * 0.019, (z + oz) * 0.019, 3) * 2 - 1);
      // Flatten Tilted Pines town & north Citadel City district cleanly!
      const townFlat = 1 - smoothstep(24, 46, Math.hypot(x + 20, z - 8));
      const cityFlat = 1 - smoothstep(18, 36, Math.hypot(x - 24, z + 26));
      let h = -3.8 + mask * (7.5 + base * 16.5 + Math.pow(ridge, 2.2) * 14.0);
      h = h * (1 - townFlat * 0.96) + 8.0 * (townFlat * 0.96);
      h = h * (1 - cityFlat * 0.92) + 11.2 * (cityFlat * 0.92);
      const beach = smoothstep(96, 118, r);
      if (beach > 0 && h > 0.6) h = h * (1 - beach * 0.55) + 0.9 * (beach * 0.55);
      return h;
    };
  }

  function buildIsland(scene, pbr, seed = 2026) {
    const rng = mulberry32(seed);
    const getHeight = makeHeightFn(seed);
    const ISLAND_SIZE = 280, SEGS = 112;
    const terrainGeo = new THREE.PlaneGeometry(ISLAND_SIZE, ISLAND_SIZE, SEGS, SEGS);
    terrainGeo.rotateX(-Math.PI * 0.5);

    const pos = terrainGeo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const cSand = new THREE.Color(0xdcc689);
    const cGrass = new THREE.Color(0x479e43);
    const cLush = new THREE.Color(0x286f30);
    const cDirt = new THREE.Color(0x7c746a);
    const cRock = new THREE.Color(0x646c78);
    const cSnow = new THREE.Color(0xdbe6f2);
    const tmp = new THREE.Color();

    for (let i = 0; i < pos.count; i++) pos.setY(i, getHeight(pos.getX(i), pos.getZ(i)));
    terrainGeo.computeVertexNormals();
    const norm = terrainGeo.attributes.normal;

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      const slope = 1 - Math.max(0, norm.getY(i));
      const dTown = Math.hypot(x + 20, z - 8);
      const dCity = Math.hypot(x - 24, z + 26);
      if (y < 1.8) tmp.copy(cSand);
      else if (dTown < 24 || dCity < 19) tmp.copy(cDirt).lerp(cRock, 0.35);
      else if (y < 13.5) tmp.copy(cGrass).lerp(cLush, smoothstep(5, 13, y) * 0.55);
      else if (y < 21.5) tmp.copy(cLush).lerp(cRock, smoothstep(13.5, 20.5, y));
      else tmp.copy(cRock).lerp(cSnow, smoothstep(21.5, 27, y));
      if (slope > 0.18) tmp.lerp(cRock, smoothstep(0.18, 0.42, slope));
      colors[i * 3] = tmp.r; colors[i * 3 + 1] = tmp.g; colors[i * 3 + 2] = tmp.b;
    }
    terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const terrainMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: pbr.terrainTex.map, normalMap: pbr.terrainTex.normalMap,
      roughnessMap: pbr.terrainTex.roughnessMap, aoMap: pbr.terrainTex.aoMap,
      aoMapIntensity: 0.58, normalScale: new THREE.Vector2(1.45, 1.45), roughness: 0.90, metalness: 0.02
    });
    const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
    terrainMesh.receiveShadow = true;
    scene.add(terrainMesh);

    const worldGroup = new THREE.Group();
    scene.add(worldGroup);

    const colliders = [], props = [], chests = [], instancedGroups = {};
    const makeStd = (t, r, m, ns = 1.25, ao = 0.65) => new THREE.MeshStandardMaterial({
      map: t.map, normalMap: t.normalMap, roughnessMap: t.roughnessMap, aoMap: t.aoMap,
      metalnessMap: t.metalnessMap || null, normalScale: new THREE.Vector2(ns, ns),
      aoMapIntensity: ao, roughness: r, metalness: m
    });

    const matWood = makeStd(pbr.wood, 0.85, 0.10, 0.92, 0.62);
    const matBrick = makeStd(pbr.brick, 0.92, 0.04, 1.25, 0.72);
    const matMetal = makeStd(pbr.metal, 0.82, 0.92, 1.35, 0.62);
    const matRoof = makeStd(pbr.roof, 0.88, 0.06, 1.50, 0.72);
    const matPlaster = makeStd(pbr.plaster, 0.90, 0.03, 1.15, 0.62);
    const matRock = makeStd(pbr.rock, 0.92, 0.04, 1.70, 0.75);
    const matAsphalt = makeStd(pbr.asphalt, 0.88, 0.08, 1.35, 0.55);
    const matBark = makeStd(pbr.bark, 0.95, 0.0, 1.65, 0.75);
    const matFoliage = makeStd(pbr.foliage, 0.82, 0.02, 1.45, 0.70);
    const matGlassWall = new THREE.MeshPhysicalMaterial({
      map: pbr.glassWall.map, normalMap: pbr.glassWall.normalMap, roughnessMap: pbr.glassWall.roughnessMap,
      metalnessMap: pbr.glassWall.metalnessMap, normalScale: new THREE.Vector2(1.1, 1.1),
      roughness: 0.45, metalness: 0.92, clearcoat: 0.85, clearcoatRoughness: 0.08
    });
    const matFrame = new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.42, metalness: 0.72 });
    const matWinGlass = new THREE.MeshPhysicalMaterial({
      color: 0x8cc2f0, emissive: 0x3b2c12, emissiveIntensity: 0.18,
      roughness: 0.06, metalness: 0.72, clearcoat: 1.0, clearcoatRoughness: 0.03
    });
    const matGold = new THREE.MeshStandardMaterial({ color: 0xfbbf24, emissive: 0xb45309, emissiveIntensity: 0.45, metalness: 0.92, roughness: 0.20 });
    const matChestBeam = new THREE.MeshBasicMaterial({ color: 0xfde047, transparent: true, opacity: 0.17, depthWrite: false, side: THREE.DoubleSide });
    const matLampBulb = new THREE.MeshBasicMaterial({ color: 0xfff3c4 });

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
      const trim = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.10, 0.82), matWood); trim.position.y = 0.52;
      const lid = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.30, 0.78), matGold); lid.position.set(0, 0.68, -0.36);
      const latch = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.22, 0.08), matMetal); latch.position.set(0, 0.50, 0.40);
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.50, 6.0, 10, 1, true), matChestBeam); beam.position.y = 3.2;
      g.add(base, trim, lid, latch, beam); g.position.set(cx, cy, cz); worldGroup.add(g);
      chests.push({ id: chests.length, x: cx, y: cy, z: cz, opened: false, mesh: g, lid, beam });
    }

    // Real Framed Mullion Window helper (glass + dark steel frame + cross mullions!)
    function addWindow(parent, x, y, z, rotY = 0) {
      const wg = new THREE.Group();
      const glass = new THREE.Mesh(new THREE.BoxGeometry(1.32, 1.12, 0.08), matWinGlass);
      const top = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.12, 0.16), matFrame); top.position.y = 0.58;
      const bot = top.clone(); bot.position.y = -0.58;
      const left = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.24, 0.16), matFrame); left.position.x = -0.68;
      const right = left.clone(); right.position.x = 0.68;
      const mv = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.14, 0.12), matFrame);
      const mh = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.06, 0.12), matFrame);
      wg.add(glass, top, bot, left, right, mv, mh);
      wg.position.set(x, y, z); wg.rotation.y = rotY;
      parent.add(wg);
    }

    function buildHouse(cx, cz, w, d, floors, wallMat, rotY = 0) {
      const g = new THREE.Group();
      const gy = Math.max(0.8, getHeight(cx, cz));
      const fh = 3.6, totalH = floors * fh, t = 0.40;
      const plinth = new THREE.Mesh(new THREE.BoxGeometry(w + 0.7, 5.2, d + 0.7), matRock);
      plinth.position.y = -2.5; plinth.receiveShadow = true; g.add(plinth);
      const floorSlab = new THREE.Mesh(new THREE.BoxGeometry(w, 0.25, d), matWood);
      floorSlab.position.y = 0.12; floorSlab.receiveShadow = true; g.add(floorSlab);

      const wallDefs = [
        [0, totalH * 0.5, -d * 0.5, w, totalH, t],
        [-w * 0.5, totalH * 0.5, 0, t, totalH, d],
        [w * 0.5, totalH * 0.5, 0, t, totalH, d],
        [-w * 0.30, totalH * 0.5, d * 0.5, w * 0.40, totalH, t],
        [w * 0.30, totalH * 0.5, d * 0.5, w * 0.40, totalH, t],
        [0, fh - 0.6, d * 0.5, w * 0.22, 1.2, t]
      ];
      g.position.set(cx, gy, cz); g.rotation.y = rotY; worldGroup.add(g);
      const cos = Math.cos(rotY), sin = Math.sin(rotY);
      const toW = (lx, ly, lz) => [cx + lx * cos + lz * sin, gy + ly, cz - lx * sin + lz * cos];
      for (const [lx, ly, lz, bw, bh, bd] of wallDefs) {
        const m = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), wallMat);
        m.position.set(lx, ly, lz); m.castShadow = true; m.receiveShadow = true; g.add(m);
        const [wx, wy, wz] = toW(lx, ly, lz);
        const rot90 = Math.abs(Math.sin(rotY)) > 0.7;
        addBoxCol(wx, wy, wz, rot90 ? bd : bw, bh, rot90 ? bw : bd, m, { hp: 220, matType: wallMat === matBrick ? 'brick' : 'wood', destructible: true });
      }
      // Corner timber/steel pilasters for architectural depth!
      for (const sx of [-w * 0.5, w * 0.5]) for (const sz of [-d * 0.5, d * 0.5]) {
        const p = new THREE.Mesh(new THREE.BoxGeometry(0.46, totalH + 0.1, 0.46), matFrame);
        p.position.set(sx, totalH * 0.5, sz); p.castShadow = true; g.add(p);
      }
      // Framed mullioned glass windows on back & both sides!
      for (let fl = 0; fl < floors; fl++) {
        const wy = fl * fh + 2.0;
        addWindow(g, -w * 0.27, wy, -d * 0.5 - 0.18, 0);
        addWindow(g, w * 0.27, wy, -d * 0.5 - 0.18, 0);
        addWindow(g, -w * 0.5 - 0.18, wy, 0, Math.PI * 0.5);
        addWindow(g, w * 0.5 + 0.18, wy, 0, Math.PI * 0.5);
      }
      const roof = new THREE.Mesh(new THREE.ConeGeometry(Math.max(w, d) * 0.80, 2.9, 4), matRoof);
      roof.position.y = totalH + 1.42; roof.rotation.y = Math.PI * 0.25; roof.scale.set(w / Math.max(w, d), 1, d / Math.max(w, d));
      roof.castShadow = true; roof.receiveShadow = true; g.add(roof);
      addBoxCol(cx, gy + 0.02, cz, w + 0.2, 0.45, d + 0.2, floorSlab, { hp: 9999 });
      const [chX, chY, chZ] = toW((rng() - 0.5) * (w - 3.2), 0.24, -d * 0.25);
      addChest(chX, chY, chZ);
    }

    // Multi-story glass-and-concrete Skyscraper Tower (Citadel City!)
    function buildTower(cx, cz, w, d, h) {
      const gy = Math.max(1.0, getHeight(cx, cz));
      const g = new THREE.Group(); g.position.set(cx, gy, cz); worldGroup.add(g);
      const plinth = new THREE.Mesh(new THREE.BoxGeometry(w + 1.0, 6.0, d + 1.0), matRock);
      plinth.position.y = -2.9; plinth.receiveShadow = true; g.add(plinth);
      const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), matGlassWall);
      body.position.y = h * 0.5; body.castShadow = true; body.receiveShadow = true; g.add(body);
      for (const sx of [-w * 0.5, w * 0.5]) for (const sz of [-d * 0.5, d * 0.5]) {
        const col = new THREE.Mesh(new THREE.BoxGeometry(0.8, h + 0.3, 0.8), matPlaster);
        col.position.set(sx, h * 0.5, sz); col.castShadow = true; g.add(col);
      }
      const parapet = new THREE.Mesh(new THREE.BoxGeometry(w + 0.6, 0.8, d + 0.6), matPlaster);
      parapet.position.y = h + 0.4; parapet.castShadow = true; parapet.receiveShadow = true; g.add(parapet);
      // Rooftop AC unit & beacon antenna!
      const ac = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.3, 2.0), matMetal); ac.position.set(1.5, h + 1.4, -1.2); g.add(ac);
      const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.14, 5.2, 6), matMetal); ant.position.set(-1.5, h + 3.4, 1.0); g.add(ant);
      const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.28, 8, 8), new THREE.MeshBasicMaterial({ color: 0xff3b5c })); beacon.position.set(-1.5, h + 6.0, 1.0); g.add(beacon);
      addBoxCol(cx, gy + h * 0.5, cz, w, h, d, body, { hp: 9999, destructible: true, matType: 'brick' });
      addChest(cx, gy + h + 0.8, cz);
    }

    function buildWatchtower(cx, cz) {
      const gy = Math.max(1.2, getHeight(cx, cz));
      const g = new THREE.Group(); g.position.set(cx, gy, cz); worldGroup.add(g);
      const h = 11.5;
      for (const [lx, lz] of [[-2.1, -2.1], [2.1, -2.1], [-2.1, 2.1], [2.1, 2.1]]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.45, h + 3.0, 0.45), matMetal);
        leg.position.set(lx, h * 0.5 - 1.2, lz); leg.castShadow = true; g.add(leg);
        addBoxCol(cx + lx, gy + h * 0.5, cz + lz, 0.55, h, 0.55, leg, { hp: 400, matType: 'metal', destructible: true });
      }
      const deck = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.36, 5.6), matWood);
      deck.position.y = h - 2.2; deck.castShadow = true; deck.receiveShadow = true; g.add(deck);
      addBoxCol(cx, gy + h - 2.2, cz, 5.6, 0.4, 5.6, deck, { hp: 9999 });
      const roof = new THREE.Mesh(new THREE.BoxGeometry(6.2, 0.4, 6.2), matMetal); roof.position.y = h + 1.2; roof.castShadow = true; g.add(roof);
      for (const [lx, lz, rw, rd] of [[0, -2.6, 5.4, 0.22], [0, 2.6, 5.4, 0.22], [-2.6, 0, 0.22, 5.4], [2.6, 0, 0.22, 5.4]]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(rw, 1.0, rd), matMetal); rail.position.set(lx, h - 1.5, lz); g.add(rail);
      }
      addChest(cx, gy + h - 2.0, cz);
    }

    function buildWarehouse(cx, cz) {
      const gy = Math.max(0.8, getHeight(cx, cz));
      const g = new THREE.Group(); g.position.set(cx, gy, cz); worldGroup.add(g);
      const w = 13, d = 9.5, h = 5.4;
      const plinth = new THREE.Mesh(new THREE.BoxGeometry(w + 0.6, 4.5, d + 0.6), matRock); plinth.position.y = -2.1; plinth.receiveShadow = true; g.add(plinth);
      const floor = new THREE.Mesh(new THREE.BoxGeometry(w, 0.24, d), matMetal); floor.position.y = 0.12; floor.receiveShadow = true; g.add(floor);
      addBoxCol(cx, gy - 0.1, cz, w, 0.45, d, floor, { hp: 9999 });
      const walls = [
        [0, h * 0.5, -d * 0.5, w, h, 0.4], [-w * 0.5, h * 0.5, 0, 0.4, h, d], [w * 0.5, h * 0.5, 0, 0.4, h, d],
        [-w * 0.35, h * 0.5, d * 0.5, w * 0.30, h, 0.4], [w * 0.35, h * 0.5, d * 0.5, w * 0.30, h, 0.4]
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

    // Asphalt avenue through Tilted Pines (reflective wet PBR road for SSR ray tracing!)
    const roadMesh = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.14, 42), matAsphalt);
    roadMesh.position.set(-20.0, 8.02, 10.0); roadMesh.receiveShadow = true; worldGroup.add(roadMesh);
    const crossRoad = new THREE.Mesh(new THREE.BoxGeometry(36, 0.14, 5.2), matAsphalt);
    crossRoad.position.set(-20.0, 8.01, 9.5); crossRoad.receiveShadow = true; worldGroup.add(crossRoad);
    // Painted dashed yellow road stripe!
    const stripeMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });
    for (let z = -8; z <= 28; z += 4.5) {
      const s = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 2.1), stripeMat);
      s.rotation.x = -Math.PI * 0.5; s.position.set(-20.0, 8.10, z); worldGroup.add(s);
    }

    // 1. Tilted Pines (village avenue!)
    buildHouse(-28, 2, 9.2, 8.2, 1, matBrick, 0);
    buildHouse(-13, 1, 8.6, 8.2, 1, matPlaster, -Math.PI * 0.5);
    buildHouse(-27, 17, 9.6, 8.4, 2, matWood, Math.PI);
    buildWarehouse(-10, 18);
    // 2. Citadel City (glass skyscraper skyline district!)
    buildTower(20, -24, 9.2, 9.2, 19);
    buildTower(33, -20, 8.6, 8.6, 26);
    buildTower(22, -37, 8.4, 8.4, 15);
    buildWatchtower(10, -38);
    // 3. Coastal Pier Hut & Outposts
    buildHouse(32, 42, 8.0, 7.2, 1, matWood, Math.PI * 0.25);
    buildWatchtower(-44, -36);
    buildWarehouse(44, -6);

    for (let i = 0; i < 6; i++) {
      const a = rng() * Math.PI * 2, r = 24 + rng() * 58;
      const cx = Math.cos(a) * r, cz = Math.sin(a) * r, cy = getHeight(cx, cz);
      if (cy > 2.2) addChest(cx, cy + 0.04, cz);
    }

    // ==== MASSIVE INSTANCED MESH WORLD (low draw calls, high fidelity!) ====
    const dummy = new THREE.Object3D();
    const zeroMat = new THREE.Matrix4().makeScale(0, 0, 0);
    const occupied = [[-20, 10, 26], [24, -26, 22], [10, -38, 10], [32, 42, 10], [-44, -36, 9], [44, -6, 12]];

    // A) Instanced Street Lamps lining Tilted Pines Avenue (1 draw call per part!)
    const lampCoords = [[-23.6, 24], [-16.4, 24], [-23.6, 13], [-16.4, 13], [-23.6, 4], [-16.4, 4], [-23.6, -6], [-16.4, -6]];
    const lampPole = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.10, 0.14, 5.2, 7), matFrame, lampCoords.length);
    const lampHead = new THREE.InstancedMesh(new THREE.BoxGeometry(0.85, 0.18, 0.42), matFrame, lampCoords.length);
    const lampGlow = new THREE.InstancedMesh(new THREE.BoxGeometry(0.68, 0.08, 0.30), matLampBulb, lampCoords.length);
    lampPole.castShadow = true;
    lampCoords.forEach(([lx, lz], i) => {
      const ly = getHeight(lx, lz);
      const side = lx < -20 ? 1 : -1;
      dummy.position.set(lx, ly + 2.6, lz); dummy.rotation.set(0, 0, 0); dummy.scale.set(1, 1, 1); dummy.updateMatrix(); lampPole.setMatrixAt(i, dummy.matrix);
      dummy.position.set(lx + side * 0.45, ly + 5.2, lz); dummy.updateMatrix(); lampHead.setMatrixAt(i, dummy.matrix);
      dummy.position.set(lx + side * 0.45, ly + 5.10, lz); dummy.updateMatrix(); lampGlow.setMatrixAt(i, dummy.matrix);
    });
    worldGroup.add(lampPole, lampHead, lampGlow);

    // B) Instanced Forest: 300 Harvestable Pine Trees (4 draw calls TOTAL instead of 1,200!)
    const MAX_TREES = 300;
    const tPos = [];
    for (let tries = 0; tries < 1400 && tPos.length < MAX_TREES; tries++) {
      const a = rng() * Math.PI * 2, r = 8 + Math.sqrt(rng()) * 98;
      const x = Math.cos(a) * r, z = Math.sin(a) * r, y = getHeight(x, z);
      if (y < 2.2 || y > 22.5) continue;
      if (occupied.some(([ox, oz, rad]) => Math.hypot(x - ox, z - oz) < rad)) continue;
      tPos.push({ x, y, z, s: 0.78 + rng() * 0.56, ry: rng() * Math.PI * 2 });
    }
    const nTrees = tPos.length;
    const iTrunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.22, 0.42, 4.2, 7), matBark, nTrees);
    const iCone1 = new THREE.InstancedMesh(new THREE.ConeGeometry(2.65, 4.2, 8), matFoliage, nTrees);
    const iCone2 = new THREE.InstancedMesh(new THREE.ConeGeometry(2.05, 3.6, 8), matFoliage, nTrees);
    const iCone3 = new THREE.InstancedMesh(new THREE.ConeGeometry(1.32, 2.8, 8), matFoliage, nTrees);
    iTrunk.castShadow = iCone1.castShadow = iCone2.castShadow = true;
    iCone1.receiveShadow = iCone2.receiveShadow = iCone3.receiveShadow = true;
    const tint = new THREE.Color();
    tPos.forEach((tr, i) => {
      dummy.rotation.set(0, tr.ry, 0); dummy.scale.setScalar(tr.s);
      dummy.position.set(tr.x, tr.y + 1.9 * tr.s, tr.z); dummy.updateMatrix(); iTrunk.setMatrixAt(i, dummy.matrix);
      dummy.position.set(tr.x, tr.y + 4.1 * tr.s, tr.z); dummy.updateMatrix(); iCone1.setMatrixAt(i, dummy.matrix);
      dummy.position.set(tr.x, tr.y + 6.1 * tr.s, tr.z); dummy.updateMatrix(); iCone2.setMatrixAt(i, dummy.matrix);
      dummy.position.set(tr.x, tr.y + 7.8 * tr.s, tr.z); dummy.updateMatrix(); iCone3.setMatrixAt(i, dummy.matrix);
      tint.setHSL(0.29 + (rng() - 0.5) * 0.06, 0.12, 0.88 + rng() * 0.22);
      iCone1.setColorAt(i, tint); iCone2.setColorAt(i, tint); iCone3.setColorAt(i, tint);
      props.push({
        x: tr.x, y: tr.y, z: tr.z, r: 0.95 * tr.s, hp: 100, maxHp: 100, matType: 'wood', amount: 30, alive: true,
        hide() { [iTrunk, iCone1, iCone2, iCone3].forEach(im => { im.setMatrixAt(i, zeroMat); im.instanceMatrix.needsUpdate = true; }); }
      });
    });
    if (iCone1.instanceColor) iCone1.instanceColor.needsUpdate = iCone2.instanceColor.needsUpdate = iCone3.instanceColor.needsUpdate = true;
    worldGroup.add(iTrunk, iCone1, iCone2, iCone3);

    // C) Instanced Granite Boulders: 88 harvestable rocks (1 draw call!)
    const rPos = [];
    for (let tries = 0; tries < 420 && rPos.length < 88; tries++) {
      const a = rng() * Math.PI * 2, r = 10 + Math.sqrt(rng()) * 98;
      const x = Math.cos(a) * r, z = Math.sin(a) * r, y = getHeight(x, z);
      if (y < 1.5 || y > 24.5) continue;
      if (occupied.some(([ox, oz, rad]) => Math.hypot(x - ox, z - oz) < rad)) continue;
      rPos.push({ x, y, z, s: 0.7 + rng() * 1.0 });
    }
    const iRocks = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1.45, 1), matRock, rPos.length);
    iRocks.castShadow = iRocks.receiveShadow = true;
    rPos.forEach((rk, i) => {
      dummy.position.set(rk.x, rk.y + 0.50 * rk.s, rk.z);
      dummy.rotation.set(rng() * 0.5, rng() * 6.28, rng() * 0.5);
      dummy.scale.set(rk.s * 1.18, rk.s * 0.82, rk.s); dummy.updateMatrix();
      iRocks.setMatrixAt(i, dummy.matrix);
      props.push({
        x: rk.x, y: rk.y, z: rk.z, r: 1.42 * rk.s, hp: 130, maxHp: 130, matType: 'brick', amount: 28, alive: true,
        hide() { iRocks.setMatrixAt(i, zeroMat); iRocks.instanceMatrix.needsUpdate = true; }
      });
    });
    worldGroup.add(iRocks);

    // D) Instanced Scrap Metal Crates: 48 harvestable crates (1 draw call!)
    const cPos = [];
    for (let tries = 0; tries < 220 && cPos.length < 48; tries++) {
      const a = rng() * Math.PI * 2, r = 12 + rng() * 82;
      const x = Math.cos(a) * r, z = Math.sin(a) * r, y = getHeight(x, z);
      if (y < 2.2) continue;
      if (occupied.some(([ox, oz, rad]) => Math.hypot(x - ox, z - oz) < rad * 0.72)) continue;
      cPos.push({ x, y, z, ry: rng() * 6.28 });
    }
    const iCrates = new THREE.InstancedMesh(new THREE.BoxGeometry(1.5, 1.4, 1.5), matMetal, cPos.length);
    iCrates.castShadow = iCrates.receiveShadow = true;
    cPos.forEach((cr, i) => {
      dummy.position.set(cr.x, cr.y + 0.68, cr.z); dummy.rotation.set(0, cr.ry, 0); dummy.scale.set(1, 1, 1); dummy.updateMatrix();
      iCrates.setMatrixAt(i, dummy.matrix);
      props.push({
        x: cr.x, y: cr.y, z: cr.z, r: 1.0, hp: 110, maxHp: 110, matType: 'metal', amount: 26, alive: true,
        hide() { iCrates.setMatrixAt(i, zeroMat); iCrates.instanceMatrix.needsUpdate = true; }
      });
    });
    worldGroup.add(iCrates);

    // E) Instanced Wild Grass Tufts: 1,200 blades across green hills (1 draw call!)
    const gPos = [];
    for (let tries = 0; tries < 2600 && gPos.length < 1200; tries++) {
      const a = rng() * Math.PI * 2, r = 6 + Math.sqrt(rng()) * 96;
      const x = Math.cos(a) * r, z = Math.sin(a) * r, y = getHeight(x, z);
      if (y < 2.0 || y > 16.5) continue;
      if (Math.hypot(x + 20, z - 10) < 22 || Math.hypot(x - 24, z + 26) < 18) continue;
      gPos.push({ x, y, z, s: 0.65 + rng() * 0.75, ry: rng() * 3.14 });
    }
    const iGrass = new THREE.InstancedMesh(new THREE.ConeGeometry(0.28, 0.92, 3), new THREE.MeshStandardMaterial({ color: 0x4fb847, roughness: 0.82, metalness: 0.0 }), gPos.length);
    gPos.forEach((gr, i) => {
      dummy.position.set(gr.x, gr.y + 0.34 * gr.s, gr.z); dummy.rotation.set(0, gr.ry, (rng() - 0.5) * 0.25);
      dummy.scale.set(gr.s, gr.s, gr.s * 0.6); dummy.updateMatrix();
      iGrass.setMatrixAt(i, dummy.matrix);
      tint.setHSL(0.28 + (rng() - 0.5) * 0.06, 0.55, 0.42 + rng() * 0.16);
      iGrass.setColorAt(i, tint);
    });
    if (iGrass.instanceColor) iGrass.instanceColor.needsUpdate = true;
    worldGroup.add(iGrass);

    instancedGroups.trees = nTrees; instancedGroups.rocks = rPos.length;
    instancedGroups.crates = cPos.length; instancedGroups.grass = gPos.length; instancedGroups.lamps = lampCoords.length;

    // Pre-bake 128×128 minimap terrain image
    const mini = document.createElement('canvas'); mini.width = mini.height = 128;
    const mctx = mini.getContext('2d'), mimg = mctx.createImageData(128, 128);
    for (let py = 0; py < 128; py++) for (let px = 0; px < 128; px++) {
      const wx = (px / 127 - 0.5) * ISLAND_SIZE, wz = (py / 127 - 0.5) * ISLAND_SIZE, h = getHeight(wx, wz);
      const i = (py * 128 + px) * 4;
      if (h < 0.0) { mimg.data[i]=14; mimg.data[i+1]=82; mimg.data[i+2]=128; }
      else if (h < 1.8) { mimg.data[i]=216; mimg.data[i+1]=196; mimg.data[i+2]=134; }
      else if (Math.hypot(wx + 20, wz - 10) < 22 || Math.hypot(wx - 24, wz + 26) < 18) { mimg.data[i]=112; mimg.data[i+1]=114; mimg.data[i+2]=120; }
      else if (h < 14) { mimg.data[i]=62; mimg.data[i+1]=142; mimg.data[i+2]=64; }
      else if (h < 22) { mimg.data[i]=108; mimg.data[i+1]=114; mimg.data[i+2]=126; }
      else { mimg.data[i]=215; mimg.data[i+1]=225; mimg.data[i+2]=235; }
      mimg.data[i+3] = 255;
    }
    mctx.putImageData(mimg, 0, 0);

    return {
      ISLAND_SIZE, getHeight, terrainMesh, worldGroup, colliders, props, chests,
      mats: { wood: matWood, brick: matBrick, metal: matMetal },
      minimapCanvas: mini,
      counts: { trees: nTrees, rocks: rPos.length, crates: cPos.length, grass: gPos.length, chests: chests.length, buildings: 12, lamps: lampCoords.length }
    };
  }

  window.XonoliteBRTerrain = { mulberry32, buildIsland };
})();
