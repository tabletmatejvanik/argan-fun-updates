// Xonolite Royale br3 — Noise-Sculpted Organic Pines & Oaks, Craggy Rocks, Shrubs, Sidewalk Curbs, Eaves/Chimneys & InstancedMesh City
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

  // Fast deterministic 3D value noise for organic vertex displacement (trees, rocks, shrubs!)
  function h3(x, y, z) {
    const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
    return s - Math.floor(s);
  }
  function noise3(x, y, z) {
    const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
    const fx = x - ix, fy = y - iy, fz = z - iz;
    const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy), uz = fz * fz * (3 - 2 * fz);
    const lerp = (a, b, t) => a + (b - a) * t;
    const n00 = lerp(h3(ix, iy, iz), h3(ix + 1, iy, iz), ux);
    const n10 = lerp(h3(ix, iy + 1, iz), h3(ix + 1, iy + 1, iz), ux);
    const n01 = lerp(h3(ix, iy, iz + 1), h3(ix + 1, iy, iz + 1), ux);
    const n11 = lerp(h3(ix, iy + 1, iz + 1), h3(ix + 1, iy + 1, iz + 1), ux);
    return lerp(lerp(n00, n10, uy), lerp(n01, n11, uy), uz);
  }
  function fbm3(x, y, z) {
    return noise3(x, y, z) * 0.55 + noise3(x * 2.07 + 4.1, y * 2.03 + 1.7, z * 2.11 + 8.3) * 0.30 + noise3(x * 4.19, y * 4.13, z * 4.23) * 0.15;
  }

  // Sculpted organic foliage cloud (NO smooth cone / NO toilet brush!)
  // Uses multi-octave 3D FBM lobe displacement + vertex-color AO (darker underside, sunlit upper tips!)
  function makeFoliageGeo(baseR, squashY, droopAmt, freq, seed, detail = 2, isPine = false) {
    const geo = new THREE.IcosahedronGeometry(baseR, detail);
    const pos = geo.attributes.position;
    const cols = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      let x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      const len = Math.hypot(x, y, z) || 1;
      const nx = x / len, ny = y / len, nz = z / len;
      const ang = Math.atan2(nz, nx);
      const n = fbm3(nx * freq + seed, ny * freq + seed * 0.7, nz * freq - seed * 0.5);
      // Pine gets jagged radial branch-bough tufts flaring outward & drooping down!
      let radMul = 0.68 + n * 0.68;
      if (isPine) {
        const boughs = Math.pow(Math.abs(Math.sin(ang * 3.5 + seed * 2.1)), 0.65);
        const flare = Math.max(0.28, 1.0 - Math.max(0, ny) * 0.72);
        radMul = (0.52 + boughs * 0.44 + n * 0.52) * (0.45 + flare * 0.85);
      }
      x = nx * baseR * radMul;
      z = nz * baseR * radMul;
      y = ny * baseR * squashY * (0.76 + n * 0.48);
      if (isPine && ny < 0.15) y -= Math.hypot(x, z) * droopAmt;
      pos.setXYZ(i, x, y, z);
      // Baked crevice + vertical AO vertex color (multiplied cleanly with foliage PBR texture!)
      const ao = Math.max(0.36, Math.min(1.08, 0.48 + (ny * 0.5 + 0.5) * 0.42 + (n - 0.5) * 0.34));
      cols[i * 3] = ao * (0.94 + ny * 0.08);
      cols[i * 3 + 1] = ao * (0.98 + ny * 0.06);
      cols[i * 3 + 2] = ao * 0.90;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    geo.computeVertexNormals();
    return geo;
  }

  // Organic curved root-flared tree trunk!
  function makeCurvedTrunkGeo(rTop, rBot, h, curveX, curveZ, seed) {
    const geo = new THREE.CylinderGeometry(rTop, rBot, h, 8, 7);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      let x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      const t = (y + h * 0.5) / h; // 0 = ground, 1 = top
      const flare = Math.pow(Math.max(0, 1 - t * 3.2), 2.0) * 0.65;
      const ang = Math.atan2(z, x);
      const roots = 1 + flare * (0.7 + 0.55 * Math.sin(ang * 4.0 + seed));
      const bump = 0.88 + fbm3(x * 3.2 + seed, y * 1.4, z * 3.2) * 0.28;
      x = x * roots * bump + Math.sin(t * Math.PI * 0.85) * curveX * t;
      z = z * roots * bump + Math.sin(t * Math.PI * 0.72 + 1.0) * curveZ * t;
      pos.setXYZ(i, x, y, z);
    }
    geo.computeVertexNormals();
    return geo;
  }

  // Craggy stratified noise-sculpted boulder (NO smooth dodecahedron balls!)
  function makeCraggyRockGeo(baseR, seed) {
    const geo = new THREE.IcosahedronGeometry(baseR, 2);
    const pos = geo.attributes.position;
    const cols = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i), vy = pos.getY(i), vz = pos.getZ(i);
      const len = Math.hypot(vx, vy, vz) || 1;
      const nx = vx / len, ny = vy / len, nz = vz / len;
      const n = fbm3(nx * 1.85 + seed, ny * 2.4 + seed, nz * 1.85 - seed);
      const strata = Math.sin(ny * 10.0 + n * 3.0) * 0.08;
      const facet = Math.min(1.0, Math.abs(n - 0.5) * 2.1);
      const rMul = 0.62 + n * 0.66 - facet * 0.14 + strata;
      // Flatten base softly so rocks sit firmly in ground
      const yMul = ny < -0.25 ? 0.55 : 0.82;
      pos.setXYZ(i, nx * baseR * rMul * 1.15, ny * baseR * rMul * yMul, nz * baseR * rMul);
      const shade = 0.62 + n * 0.45 + strata * 0.8;
      cols[i * 3] = shade; cols[i * 3 + 1] = shade * 1.01; cols[i * 3 + 2] = shade * 1.04;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    geo.computeVertexNormals();
    return geo;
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
      const micro = (fbm((x + ox * 2) * 0.07, (z - oz) * 0.07, 2) - 0.5) * 1.1;
      const townFlat = 1 - smoothstep(24, 46, Math.hypot(x + 20, z - 8));
      const cityFlat = 1 - smoothstep(18, 36, Math.hypot(x - 24, z + 26));
      let h = -3.8 + mask * (7.5 + base * 16.5 + Math.pow(ridge, 2.2) * 14.0 + micro);
      h = h * (1 - townFlat * 0.97) + 8.0 * (townFlat * 0.97);
      h = h * (1 - cityFlat * 0.93) + 11.2 * (cityFlat * 0.93);
      const beach = smoothstep(96, 118, r);
      if (beach > 0 && h > 0.6) h = h * (1 - beach * 0.55) + 0.9 * (beach * 0.55);
      return h;
    };
  }

  function buildIsland(scene, pbr, seed = 2026) {
    const rng = mulberry32(seed);
    const getHeight = makeHeightFn(seed);
    const ISLAND_SIZE = 280, SEGS = 120;
    const terrainGeo = new THREE.PlaneGeometry(ISLAND_SIZE, ISLAND_SIZE, SEGS, SEGS);
    terrainGeo.rotateX(-Math.PI * 0.5);

    const pos = terrainGeo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const cSand = new THREE.Color(0xdcc689), cGrass = new THREE.Color(0x479c42), cLush = new THREE.Color(0x286b2e);
    const cDirt = new THREE.Color(0x7c746a), cRock = new THREE.Color(0x646c78), cSnow = new THREE.Color(0xdbe6f2);
    const tmp = new THREE.Color();

    for (let i = 0; i < pos.count; i++) pos.setY(i, getHeight(pos.getX(i), pos.getZ(i)));
    terrainGeo.computeVertexNormals();
    const norm = terrainGeo.attributes.normal;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      const slope = 1 - Math.max(0, norm.getY(i));
      const dTown = Math.hypot(x + 20, z - 8), dCity = Math.hypot(x - 24, z + 26);
      const patch = fbm3(x * 0.08, 0.5, z * 0.08);
      if (y < 1.8) tmp.copy(cSand);
      else if (dTown < 24 || dCity < 19) tmp.copy(cDirt).lerp(cRock, 0.30 + patch * 0.2);
      else if (y < 13.5) tmp.copy(cGrass).lerp(cLush, smoothstep(5, 13, y) * 0.45 + (patch - 0.5) * 0.4);
      else if (y < 21.5) tmp.copy(cLush).lerp(cRock, smoothstep(13.5, 20.5, y));
      else tmp.copy(cRock).lerp(cSnow, smoothstep(21.5, 27, y));
      if (slope > 0.17) tmp.lerp(cRock, smoothstep(0.17, 0.40, slope));
      colors[i * 3] = tmp.r; colors[i * 3 + 1] = tmp.g; colors[i * 3 + 2] = tmp.b;
    }
    terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const terrainMat = new THREE.MeshStandardMaterial({
      vertexColors: true, map: pbr.terrainTex.map, normalMap: pbr.terrainTex.normalMap,
      roughnessMap: pbr.terrainTex.roughnessMap, aoMap: pbr.terrainTex.aoMap,
      aoMapIntensity: 0.62, normalScale: new THREE.Vector2(1.5, 1.5), roughness: 0.90, metalness: 0.02
    });
    const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
    terrainMesh.receiveShadow = true;
    scene.add(terrainMesh);

    const worldGroup = new THREE.Group(); scene.add(worldGroup);
    const colliders = [], props = [], chests = [];
    const makeStd = (t, r, m, ns = 1.25, ao = 0.65, vc = false) => new THREE.MeshStandardMaterial({
      map: t.map, normalMap: t.normalMap, roughnessMap: t.roughnessMap, aoMap: t.aoMap,
      metalnessMap: t.metalnessMap || null, normalScale: new THREE.Vector2(ns, ns),
      aoMapIntensity: ao, roughness: r, metalness: m, vertexColors: vc
    });

    const matWood = makeStd(pbr.wood, 0.85, 0.10, 0.92, 0.62);
    const matBrick = makeStd(pbr.brick, 0.92, 0.04, 1.25, 0.72);
    const matMetal = makeStd(pbr.metal, 0.82, 0.92, 1.35, 0.62);
    const matRoof = makeStd(pbr.roof, 0.88, 0.06, 1.50, 0.72);
    const matPlaster = makeStd(pbr.plaster, 0.90, 0.03, 1.15, 0.62);
    const matRock = makeStd(pbr.rock, 0.92, 0.04, 1.70, 0.75, true);
    const matRockPlain = makeStd(pbr.rock, 0.92, 0.04, 1.65, 0.72, false);
    const matAsphalt = makeStd(pbr.asphalt, 0.88, 0.08, 1.35, 0.55);
    const matBark = makeStd(pbr.bark, 0.96, 0.0, 1.75, 0.78);
    const matPineLeaf = makeStd(pbr.foliage, 0.80, 0.02, 1.55, 0.72, true);
    const matOakLeaf = new THREE.MeshStandardMaterial({
      map: pbr.foliage.map, normalMap: pbr.foliage.normalMap, roughnessMap: pbr.foliage.roughnessMap,
      normalScale: new THREE.Vector2(1.4, 1.4), color: 0xbfe29e, roughness: 0.82, metalness: 0.02, vertexColors: true
    });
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
      const col = { x: cx, y: cy, z: cz, hw: w * 0.5, hh: h * 0.5, hd: d * 0.5, mesh, hp: opts.hp || 9999, maxHp: opts.hp || 9999, matType: opts.matType || 'wood', destructible: Boolean(opts.destructible), isBuild: Boolean(opts.isBuild), alive: true };
      colliders.push(col); return col;
    }

    function addChest(cx, cy, cz) {
      const g = new THREE.Group();
      const base = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.52, 0.76), matGold); base.position.y = 0.26; base.castShadow = true;
      const trim = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.10, 0.82), matWood); trim.position.y = 0.52;
      const lid = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.30, 0.78), matGold); lid.position.set(0, 0.68, -0.36);
      const latch = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.22, 0.08), matMetal); latch.position.set(0, 0.50, 0.40);
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.50, 6.0, 10, 1, true), matChestBeam); beam.position.y = 3.2;
      g.add(base, trim, lid, latch, beam); g.position.set(cx, cy, cz); worldGroup.add(g);
      chests.push({ id: chests.length, x: cx, y: cy, z: cz, opened: false, mesh: g, lid, beam });
    }

    function addWindow(parent, x, y, z, rotY = 0) {
      const wg = new THREE.Group();
      const glass = new THREE.Mesh(new THREE.BoxGeometry(1.32, 1.12, 0.08), matWinGlass);
      const top = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.12, 0.16), matFrame); top.position.y = 0.58;
      const bot = top.clone(); bot.position.y = -0.58;
      const left = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.24, 0.16), matFrame); left.position.x = -0.68;
      const right = left.clone(); right.position.x = 0.68;
      const mv = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.14, 0.12), matFrame);
      const mh = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.06, 0.12), matFrame);
      wg.add(glass, top, bot, left, right, mv, mh); wg.position.set(x, y, z); wg.rotation.y = rotY; parent.add(wg);
    }

    function buildHouse(cx, cz, w, d, floors, wallMat, rotY = 0) {
      const g = new THREE.Group(), gy = Math.max(0.8, getHeight(cx, cz));
      const fh = 3.6, totalH = floors * fh, t = 0.40;
      const plinth = new THREE.Mesh(new THREE.BoxGeometry(w + 0.7, 5.2, d + 0.7), matRockPlain);
      plinth.position.y = -2.5; plinth.receiveShadow = true; g.add(plinth);
      const floorSlab = new THREE.Mesh(new THREE.BoxGeometry(w, 0.25, d), matWood);
      floorSlab.position.y = 0.12; floorSlab.receiveShadow = true; g.add(floorSlab);
      const wallDefs = [
        [0, totalH * 0.5, -d * 0.5, w, totalH, t], [-w * 0.5, totalH * 0.5, 0, t, totalH, d], [w * 0.5, totalH * 0.5, 0, t, totalH, d],
        [-w * 0.30, totalH * 0.5, d * 0.5, w * 0.40, totalH, t], [w * 0.30, totalH * 0.5, d * 0.5, w * 0.40, totalH, t], [0, fh - 0.6, d * 0.5, w * 0.22, 1.2, t]
      ];
      g.position.set(cx, gy, cz); g.rotation.y = rotY; worldGroup.add(g);
      const cos = Math.cos(rotY), sin = Math.sin(rotY);
      const toW = (lx, ly, lz) => [cx + lx * cos + lz * sin, gy + ly, cz - lx * sin + lz * cos];
      for (const [lx, ly, lz, bw, bh, bd] of wallDefs) {
        const m = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), wallMat);
        m.position.set(lx, ly, lz); m.castShadow = true; m.receiveShadow = true; g.add(m);
        const [wx, wy, wz] = toW(lx, ly, lz), rot90 = Math.abs(Math.sin(rotY)) > 0.7;
        addBoxCol(wx, wy, wz, rot90 ? bd : bw, bh, rot90 ? bw : bd, m, { hp: 220, matType: wallMat === matBrick ? 'brick' : 'wood', destructible: true });
      }
      for (const sx of [-w * 0.5, w * 0.5]) for (const sz of [-d * 0.5, d * 0.5]) {
        const p = new THREE.Mesh(new THREE.BoxGeometry(0.46, totalH + 0.1, 0.46), matFrame);
        p.position.set(sx, totalH * 0.5, sz); p.castShadow = true; g.add(p);
      }
      for (let fl = 0; fl < floors; fl++) {
        const wy = fl * fh + 2.0;
        addWindow(g, -w * 0.27, wy, -d * 0.5 - 0.18, 0); addWindow(g, w * 0.27, wy, -d * 0.5 - 0.18, 0);
        addWindow(g, -w * 0.5 - 0.18, wy, 0, Math.PI * 0.5); addWindow(g, w * 0.5 + 0.18, wy, 0, Math.PI * 0.5);
      }
      // Overhanging roof eaves + brick chimney for authentic silhouette!
      const roof = new THREE.Mesh(new THREE.ConeGeometry(Math.max(w, d) * 0.84, 3.0, 4), matRoof);
      roof.position.y = totalH + 1.48; roof.rotation.y = Math.PI * 0.25; roof.scale.set(w / Math.max(w, d), 1, d / Math.max(w, d));
      roof.castShadow = true; roof.receiveShadow = true; g.add(roof);
      const chim = new THREE.Mesh(new THREE.BoxGeometry(0.95, 2.2, 0.95), matBrick);
      chim.position.set(w * 0.24, totalH + 2.2, -d * 0.18); chim.castShadow = true; g.add(chim);
      addBoxCol(cx, gy + 0.02, cz, w + 0.2, 0.45, d + 0.2, floorSlab, { hp: 9999 });
      const [chX, chY, chZ] = toW((rng() - 0.5) * (w - 3.2), 0.24, -d * 0.25);
      addChest(chX, chY, chZ);
    }

    function buildTower(cx, cz, w, d, h) {
      const gy = Math.max(1.0, getHeight(cx, cz)), g = new THREE.Group();
      g.position.set(cx, gy, cz); worldGroup.add(g);
      const plinth = new THREE.Mesh(new THREE.BoxGeometry(w + 1.0, 6.0, d + 1.0), matRockPlain); plinth.position.y = -2.9; plinth.receiveShadow = true; g.add(plinth);
      const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), matGlassWall); body.position.y = h * 0.5; body.castShadow = true; body.receiveShadow = true; g.add(body);
      for (const sx of [-w * 0.5, w * 0.5]) for (const sz of [-d * 0.5, d * 0.5]) {
        const col = new THREE.Mesh(new THREE.BoxGeometry(0.8, h + 0.3, 0.8), matPlaster); col.position.set(sx, h * 0.5, sz); col.castShadow = true; g.add(col);
      }
      const parapet = new THREE.Mesh(new THREE.BoxGeometry(w + 0.6, 0.8, d + 0.6), matPlaster); parapet.position.y = h + 0.4; parapet.castShadow = true; g.add(parapet);
      const ac = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.3, 2.0), matMetal); ac.position.set(1.5, h + 1.4, -1.2); g.add(ac);
      const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.14, 5.2, 6), matMetal); ant.position.set(-1.5, h + 3.4, 1.0); g.add(ant);
      const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.28, 8, 8), new THREE.MeshBasicMaterial({ color: 0xff3b5c })); beacon.position.set(-1.5, h + 6.0, 1.0); g.add(beacon);
      addBoxCol(cx, gy + h * 0.5, cz, w, h, d, body, { hp: 9999, destructible: true, matType: 'brick' });
      addChest(cx, gy + h + 0.8, cz);
    }

    function buildWatchtower(cx, cz) {
      const gy = Math.max(1.2, getHeight(cx, cz)), g = new THREE.Group(); g.position.set(cx, gy, cz); worldGroup.add(g);
      const h = 11.5;
      for (const [lx, lz] of [[-2.1, -2.1], [2.1, -2.1], [-2.1, 2.1], [2.1, 2.1]]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.45, h + 3.0, 0.45), matMetal); leg.position.set(lx, h * 0.5 - 1.2, lz); leg.castShadow = true; g.add(leg);
        addBoxCol(cx + lx, gy + h * 0.5, cz + lz, 0.55, h, 0.55, leg, { hp: 400, matType: 'metal', destructible: true });
      }
      const deck = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.36, 5.6), matWood); deck.position.y = h - 2.2; deck.castShadow = true; deck.receiveShadow = true; g.add(deck);
      addBoxCol(cx, gy + h - 2.2, cz, 5.6, 0.4, 5.6, deck, { hp: 9999 });
      const roof = new THREE.Mesh(new THREE.BoxGeometry(6.2, 0.4, 6.2), matMetal); roof.position.y = h + 1.2; roof.castShadow = true; g.add(roof);
      for (const [lx, lz, rw, rd] of [[0, -2.6, 5.4, 0.22], [0, 2.6, 5.4, 0.22], [-2.6, 0, 0.22, 5.4], [2.6, 0, 0.22, 5.4]]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(rw, 1.0, rd), matMetal); rail.position.set(lx, h - 1.5, lz); g.add(rail);
      }
      addChest(cx, gy + h - 2.0, cz);
    }

    function buildWarehouse(cx, cz) {
      const gy = Math.max(0.8, getHeight(cx, cz)), g = new THREE.Group(); g.position.set(cx, gy, cz); worldGroup.add(g);
      const w = 13, d = 9.5, h = 5.4;
      const plinth = new THREE.Mesh(new THREE.BoxGeometry(w + 0.6, 4.5, d + 0.6), matRockPlain); plinth.position.y = -2.1; plinth.receiveShadow = true; g.add(plinth);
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
      const roof = new THREE.Mesh(new THREE.BoxGeometry(w + 0.8, 0.42, d + 0.8), matMetal); roof.position.y = h + 0.2; roof.castShadow = true; roof.receiveShadow = true; g.add(roof);
      addBoxCol(cx, gy + h + 0.2, cz, w + 0.6, 0.5, d + 0.6, roof, { hp: 9999 });
      addChest(cx - 3.6, gy + 0.24, cz - 2.6); addChest(cx + 3.6, gy + 0.24, cz - 2.6);
    }

    // Wet Asphalt Avenue + Raised Concrete Sidewalk Curbs + Dashed Lane Markings!
    const roadMesh = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.14, 42), matAsphalt);
    roadMesh.position.set(-20.0, 8.02, 10.0); roadMesh.receiveShadow = true; worldGroup.add(roadMesh);
    const crossRoad = new THREE.Mesh(new THREE.BoxGeometry(36, 0.14, 5.2), matAsphalt);
    crossRoad.position.set(-20.0, 8.01, 9.5); crossRoad.receiveShadow = true; worldGroup.add(crossRoad);
    for (const sx of [-23.75, -16.25]) {
      const curb = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.24, 42), matPlaster);
      curb.position.set(sx, 8.07, 10.0); curb.receiveShadow = true; curb.castShadow = true; worldGroup.add(curb);
    }
    const stripeMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });
    for (let z = -8; z <= 28; z += 4.5) {
      const s = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 2.1), stripeMat);
      s.rotation.x = -Math.PI * 0.5; s.position.set(-20.0, 8.10, z); worldGroup.add(s);
    }

    buildHouse(-28, 2, 9.2, 8.2, 1, matBrick, 0);
    buildHouse(-13, 1, 8.6, 8.2, 1, matPlaster, -Math.PI * 0.5);
    buildHouse(-27, 17, 9.6, 8.4, 2, matWood, Math.PI);
    buildWarehouse(-10, 18);
    buildTower(20, -24, 9.2, 9.2, 19);
    buildTower(33, -20, 8.6, 8.6, 26);
    buildTower(22, -37, 8.4, 8.4, 15);
    buildWatchtower(10, -38);
    buildHouse(32, 42, 8.0, 7.2, 1, matWood, Math.PI * 0.25);
    buildWatchtower(-44, -36);
    buildWarehouse(44, -6);

    for (let i = 0; i < 6; i++) {
      const a = rng() * Math.PI * 2, r = 24 + rng() * 58, cx = Math.cos(a) * r, cz = Math.sin(a) * r, cy = getHeight(cx, cz);
      if (cy > 2.2) addChest(cx, cy + 0.04, cz);
    }

    // ==== NOISE-SCULPTED INSTANCED FOREST (REAL PINES + BROADLEAF OAKS — ZERO TOILET BRUSHES!) ====
    const dummy = new THREE.Object3D();
    const zeroMat = new THREE.Matrix4().makeScale(0, 0, 0);
    const occupied = [[-20, 10, 26], [24, -26, 22], [10, -38, 10], [32, 42, 10], [-44, -36, 9], [44, -6, 12]];

    // Street Lamps along sidewalk curbs
    const lampCoords = [[-23.7, 24], [-16.3, 24], [-23.7, 13], [-16.3, 13], [-23.7, 4], [-16.3, 4], [-23.7, -6], [-16.3, -6]];
    const lampPole = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.09, 0.14, 5.2, 8), matFrame, lampCoords.length);
    const lampHead = new THREE.InstancedMesh(new THREE.BoxGeometry(0.85, 0.18, 0.42), matFrame, lampCoords.length);
    const lampGlow = new THREE.InstancedMesh(new THREE.BoxGeometry(0.68, 0.08, 0.30), matLampBulb, lampCoords.length);
    lampPole.castShadow = true;
    lampCoords.forEach(([lx, lz], i) => {
      const ly = getHeight(lx, lz), side = lx < -20 ? 1 : -1;
      dummy.position.set(lx, ly + 2.6, lz); dummy.rotation.set(0, 0, 0); dummy.scale.set(1, 1, 1); dummy.updateMatrix(); lampPole.setMatrixAt(i, dummy.matrix);
      dummy.position.set(lx + side * 0.45, ly + 5.2, lz); dummy.updateMatrix(); lampHead.setMatrixAt(i, dummy.matrix);
      dummy.position.set(lx + side * 0.45, ly + 5.10, lz); dummy.updateMatrix(); lampGlow.setMatrixAt(i, dummy.matrix);
    });
    worldGroup.add(lampPole, lampHead, lampGlow);

    // Pre-build ORGANIC noisy geometries!
    const pineTrunkGeo = makeCurvedTrunkGeo(0.18, 0.40, 4.8, 0.32, 0.18, 1.3);
    const pineBough1 = makeFoliageGeo(2.85, 0.56, 0.34, 2.4, 2.7, 2, true);
    const pineBough2 = makeFoliageGeo(2.25, 0.60, 0.30, 2.6, 5.1, 2, true);
    const pineBough3 = makeFoliageGeo(1.58, 0.66, 0.24, 2.8, 8.9, 2, true);
    const pineBough4 = makeFoliageGeo(0.95, 0.85, 0.14, 3.1, 12.4, 1, true);

    const oakTrunkGeo = makeCurvedTrunkGeo(0.24, 0.46, 4.4, 0.48, -0.32, 4.2);
    const oakCrownA = makeFoliageGeo(2.45, 0.78, 0.0, 2.3, 3.8, 2, false);
    const oakCrownB = makeFoliageGeo(1.85, 0.72, 0.0, 2.5, 7.6, 2, false);
    const oakCrownC = makeFoliageGeo(1.65, 0.68, 0.0, 2.4, 11.2, 2, false);

    const MAX_TREES = 300;
    const pinePos = [], oakPos = [];
    for (let tries = 0; tries < 1600 && (pinePos.length + oakPos.length) < MAX_TREES; tries++) {
      const a = rng() * Math.PI * 2, r = 8 + Math.sqrt(rng()) * 98;
      const x = Math.cos(a) * r, z = Math.sin(a) * r, y = getHeight(x, z);
      if (y < 2.2 || y > 22.8) continue;
      if (occupied.some(([ox, oz, rad]) => Math.hypot(x - ox, z - oz) < rad)) continue;
      const item = { x, y, z, s: 0.78 + rng() * 0.56, ry: rng() * Math.PI * 2, tilt: (rng() - 0.5) * 0.08 };
      if (y > 18.0 || rng() < 0.52) pinePos.push(item);
      else oakPos.push(item);
    }

    const tint = new THREE.Color();
    // 1. Instanced Sculpted Organic Pines (5 draw calls!)
    const nP = pinePos.length;
    const pTr = new THREE.InstancedMesh(pineTrunkGeo, matBark, nP);
    const pB1 = new THREE.InstancedMesh(pineBough1, matPineLeaf, nP);
    const pB2 = new THREE.InstancedMesh(pineBough2, matPineLeaf, nP);
    const pB3 = new THREE.InstancedMesh(pineBough3, matPineLeaf, nP);
    const pB4 = new THREE.InstancedMesh(pineBough4, matPineLeaf, nP);
    pTr.castShadow = pB1.castShadow = pB2.castShadow = pB3.castShadow = true;
    pB1.receiveShadow = pB2.receiveShadow = pB3.receiveShadow = true;
    pinePos.forEach((tr, i) => {
      dummy.rotation.set(tr.tilt, tr.ry, -tr.tilt * 0.6); dummy.scale.setScalar(tr.s);
      dummy.position.set(tr.x, tr.y + 2.1 * tr.s, tr.z); dummy.updateMatrix(); pTr.setMatrixAt(i, dummy.matrix);
      dummy.rotation.set(0, tr.ry + 0.4, 0); dummy.position.set(tr.x + 0.1 * tr.s, tr.y + 3.8 * tr.s, tr.z); dummy.updateMatrix(); pB1.setMatrixAt(i, dummy.matrix);
      dummy.rotation.set(0, tr.ry + 1.8, 0); dummy.position.set(tr.x - 0.1 * tr.s, tr.y + 5.3 * tr.s, tr.z + 0.1 * tr.s); dummy.updateMatrix(); pB2.setMatrixAt(i, dummy.matrix);
      dummy.rotation.set(0, tr.ry + 3.2, 0); dummy.position.set(tr.x + 0.15 * tr.s, tr.y + 6.7 * tr.s, tr.z - 0.05 * tr.s); dummy.updateMatrix(); pB3.setMatrixAt(i, dummy.matrix);
      dummy.rotation.set(0, tr.ry + 4.7, 0); dummy.position.set(tr.x + 0.18 * tr.s, tr.y + 7.9 * tr.s, tr.z); dummy.updateMatrix(); pB4.setMatrixAt(i, dummy.matrix);
      tint.setHSL(0.30 + (rng() - 0.5) * 0.07, 0.16, 0.85 + rng() * 0.25);
      pB1.setColorAt(i, tint); pB2.setColorAt(i, tint); pB3.setColorAt(i, tint); pB4.setColorAt(i, tint);
      props.push({
        x: tr.x, y: tr.y, z: tr.z, r: 0.92 * tr.s, hp: 100, maxHp: 100, matType: 'wood', amount: 30, alive: true,
        hide() { [pTr, pB1, pB2, pB3, pB4].forEach(im => { im.setMatrixAt(i, zeroMat); im.instanceMatrix.needsUpdate = true; }); }
      });
    });
    [pB1, pB2, pB3, pB4].forEach(im => { if (im.instanceColor) im.instanceColor.needsUpdate = true; });
    worldGroup.add(pTr, pB1, pB2, pB3, pB4);

    // 2. Instanced Sculpted Broadleaf Oaks (4 draw calls!)
    const nO = oakPos.length;
    const oTr = new THREE.InstancedMesh(oakTrunkGeo, matBark, nO);
    const oA = new THREE.InstancedMesh(oakCrownA, matOakLeaf, nO);
    const oB = new THREE.InstancedMesh(oakCrownB, matOakLeaf, nO);
    const oC = new THREE.InstancedMesh(oakCrownC, matOakLeaf, nO);
    oTr.castShadow = oA.castShadow = oB.castShadow = oC.castShadow = true;
    oA.receiveShadow = oB.receiveShadow = oC.receiveShadow = true;
    oakPos.forEach((tr, i) => {
      dummy.rotation.set(tr.tilt, tr.ry, 0); dummy.scale.setScalar(tr.s);
      dummy.position.set(tr.x, tr.y + 1.9 * tr.s, tr.z); dummy.updateMatrix(); oTr.setMatrixAt(i, dummy.matrix);
      dummy.position.set(tr.x + 0.25 * tr.s, tr.y + 4.9 * tr.s, tr.z); dummy.updateMatrix(); oA.setMatrixAt(i, dummy.matrix);
      dummy.rotation.set(0, tr.ry + 2.1, 0); dummy.position.set(tr.x - 1.3 * tr.s, tr.y + 4.5 * tr.s, tr.z + 0.9 * tr.s); dummy.updateMatrix(); oB.setMatrixAt(i, dummy.matrix);
      dummy.rotation.set(0, tr.ry + 4.0, 0); dummy.position.set(tr.x + 1.25 * tr.s, tr.y + 4.3 * tr.s, tr.z - 0.85 * tr.s); dummy.updateMatrix(); oC.setMatrixAt(i, dummy.matrix);
      tint.setHSL(0.24 + (rng() - 0.5) * 0.12, 0.28, 0.88 + rng() * 0.22);
      oA.setColorAt(i, tint); oB.setColorAt(i, tint); oC.setColorAt(i, tint);
      props.push({
        x: tr.x, y: tr.y, z: tr.z, r: 0.98 * tr.s, hp: 100, maxHp: 100, matType: 'wood', amount: 30, alive: true,
        hide() { [oTr, oA, oB, oC].forEach(im => { im.setMatrixAt(i, zeroMat); im.instanceMatrix.needsUpdate = true; }); }
      });
    });
    [oA, oB, oC].forEach(im => { if (im.instanceColor) im.instanceColor.needsUpdate = true; });
    worldGroup.add(oTr, oA, oB, oC);

    // 3. Instanced Craggy Stratified Granite Boulders (NO round balls!)
    const rockGeo = makeCraggyRockGeo(1.65, 6.4);
    const rPos = [];
    for (let tries = 0; tries < 420 && rPos.length < 88; tries++) {
      const a = rng() * Math.PI * 2, r = 10 + Math.sqrt(rng()) * 98;
      const x = Math.cos(a) * r, z = Math.sin(a) * r, y = getHeight(x, z);
      if (y < 1.5 || y > 24.5) continue;
      if (occupied.some(([ox, oz, rad]) => Math.hypot(x - ox, z - oz) < rad)) continue;
      rPos.push({ x, y, z, s: 0.65 + rng() * 1.15 });
    }
    const iRocks = new THREE.InstancedMesh(rockGeo, matRock, rPos.length);
    iRocks.castShadow = iRocks.receiveShadow = true;
    rPos.forEach((rk, i) => {
      dummy.position.set(rk.x, rk.y + 0.35 * rk.s, rk.z);
      dummy.rotation.set(rng() * 0.25, rng() * 6.28, rng() * 0.25);
      dummy.scale.set(rk.s * (0.9 + rng() * 0.4), rk.s * (0.7 + rng() * 0.4), rk.s); dummy.updateMatrix();
      iRocks.setMatrixAt(i, dummy.matrix);
      props.push({
        x: rk.x, y: rk.y, z: rk.z, r: 1.45 * rk.s, hp: 130, maxHp: 130, matType: 'brick', amount: 28, alive: true,
        hide() { iRocks.setMatrixAt(i, zeroMat); iRocks.instanceMatrix.needsUpdate = true; }
      });
    });
    worldGroup.add(iRocks);

    // 4. Instanced Organic Shrubs & Bushes (natural undergrowth around town & forest!)
    const shrubGeo = makeFoliageGeo(1.05, 0.72, 0.0, 2.8, 15.2, 1, false);
    const shPos = [];
    for (let tries = 0; tries < 500 && shPos.length < 180; tries++) {
      const a = rng() * Math.PI * 2, r = 6 + Math.sqrt(rng()) * 98;
      const x = Math.cos(a) * r, z = Math.sin(a) * r, y = getHeight(x, z);
      if (y < 2.0 || y > 18.5) continue;
      if (occupied.some(([ox, oz, rad]) => Math.hypot(x - ox, z - oz) < rad * 0.92)) continue;
      if (Math.abs(x + 20) < 4.5 && z > -10 && z < 32) continue;
      shPos.push({ x, y, z, s: 0.55 + rng() * 0.65, ry: rng() * 6.28 });
    }
    const iShrubs = new THREE.InstancedMesh(shrubGeo, matPineLeaf, shPos.length);
    iShrubs.castShadow = iShrubs.receiveShadow = true;
    shPos.forEach((sh, i) => {
      dummy.position.set(sh.x, sh.y + 0.35 * sh.s, sh.z); dummy.rotation.set(0, sh.ry, 0);
      dummy.scale.set(sh.s * 1.2, sh.s * 0.82, sh.s); dummy.updateMatrix();
      iShrubs.setMatrixAt(i, dummy.matrix);
      tint.setHSL(0.27 + (rng() - 0.5) * 0.08, 0.24, 0.85 + rng() * 0.22);
      iShrubs.setColorAt(i, tint);
    });
    if (iShrubs.instanceColor) iShrubs.instanceColor.needsUpdate = true;
    worldGroup.add(iShrubs);

    // 5. Instanced Scrap Metal Crates
    const cPos = [];
    for (let tries = 0; tries < 220 && cPos.length < 48; tries++) {
      const a = rng() * Math.PI * 2, r = 12 + rng() * 82, x = Math.cos(a) * r, z = Math.sin(a) * r, y = getHeight(x, z);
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

    // 6. Instanced Wild Grass Blades
    const gPos = [];
    for (let tries = 0; tries < 2800 && gPos.length < 1400; tries++) {
      const a = rng() * Math.PI * 2, r = 6 + Math.sqrt(rng()) * 96, x = Math.cos(a) * r, z = Math.sin(a) * r, y = getHeight(x, z);
      if (y < 2.0 || y > 16.5) continue;
      if (Math.hypot(x + 20, z - 10) < 22 || Math.hypot(x - 24, z + 26) < 18) continue;
      gPos.push({ x, y, z, s: 0.65 + rng() * 0.75, ry: rng() * 3.14 });
    }
    const iGrass = new THREE.InstancedMesh(new THREE.ConeGeometry(0.24, 0.90, 3), new THREE.MeshStandardMaterial({ color: 0x4fb847, roughness: 0.82 }), gPos.length);
    gPos.forEach((gr, i) => {
      dummy.position.set(gr.x, gr.y + 0.34 * gr.s, gr.z); dummy.rotation.set(0, gr.ry, (rng() - 0.5) * 0.25);
      dummy.scale.set(gr.s, gr.s, gr.s * 0.6); dummy.updateMatrix();
      iGrass.setMatrixAt(i, dummy.matrix);
      tint.setHSL(0.28 + (rng() - 0.5) * 0.06, 0.55, 0.42 + rng() * 0.16);
      iGrass.setColorAt(i, tint);
    });
    if (iGrass.instanceColor) iGrass.instanceColor.needsUpdate = true;
    worldGroup.add(iGrass);

    // Pre-bake 128×128 minimap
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
      counts: { trees: nP + nO, pines: nP, oaks: nO, rocks: rPos.length, shrubs: shPos.length, crates: cPos.length, grass: gPos.length, chests: chests.length, buildings: 12, lamps: lampCoords.length }
    };
  }

  window.XonoliteBRTerrain = { mulberry32, buildIsland };
})();
