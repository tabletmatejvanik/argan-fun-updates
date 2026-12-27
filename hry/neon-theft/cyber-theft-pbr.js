(function () {
'use strict';

// CYBER THEFT 3D — Sculpted PBR Texture, Lofted Geometry & Entity Builders (ct6)
function hash2(x, y) { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123; return s - Math.floor(s); }
function smoothNoise(x, y) {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  return hash2(ix, iy) + (hash2(ix + 1, iy) - hash2(ix, iy)) * ux + (hash2(ix, iy + 1) - hash2(ix, iy)) * uy + (hash2(ix, iy) - hash2(ix + 1, iy) - hash2(ix, iy + 1) + hash2(ix + 1, iy + 1)) * ux * uy;
}
function fbm(x, y, oct = 4) { let v = 0, a = 0.5, f = 1; for (let i = 0; i < oct; i++) { v += a * smoothNoise(x * f, y * f); f *= 2.02; a *= 0.5; } return v; }
function setSRGB(t) { if (THREE.SRGBColorSpace) t.colorSpace = THREE.SRGBColorSpace; return t; }
function heightToNormal(hData, size, strength) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const ctx = c.getContext('2d'), img = ctx.createImageData(size, size), d = img.data;
  const h = (x, y) => hData[((y + size) % size) * size + ((x + size) % size)];
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const dx = (h(x + 1, y) - h(x - 1, y)) * strength, dy = (h(x, y + 1) - h(x, y - 1)) * strength;
    const inv = 1 / Math.sqrt(dx * dx + dy * dy + 1), i = (y * size + x) * 4;
    d[i] = Math.round((-dx * inv * 0.5 + 0.5) * 255); d[i + 1] = Math.round((-dy * inv * 0.5 + 0.5) * 255);
    d[i + 2] = Math.round((inv * 0.5 + 0.5) * 255); d[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}

// Closed outward-normal lofted 3D car body from Z stations: [z, yBottom, yTop, halfWBottom, halfWMid, halfWTop]
function createLoftedBody(stations) {
  const ring = [];
  for (const [z, yb, yt, wb, wm, wt] of stations) {
    const ym = yb + (yt - yb) * 0.44, ys = yb + (yt - yb) * 0.84, yCrown = yt + 0.03;
    ring.push([
      [0, yb, z], [wb * 0.65, yb, z], [wb, yb + 0.06, z], [wm, ym, z],
      [wm * 0.94, ys, z], [wt, yt, z], [wt * 0.45, yCrown, z], [0, yCrown + 0.015, z],
      [-wt * 0.45, yCrown, z], [-wt, yt, z], [-wm * 0.94, ys, z], [-wm, ym, z],
      [-wb, yb + 0.06, z], [-wb * 0.65, yb, z],
    ]);
  }
  const S = ring.length, R = ring[0].length, pos = [], uvs = [], idx = [];
  for (let i = 0; i < S; i++) for (let j = 0; j < R; j++) {
    const p = ring[i][j]; pos.push(p[0], p[1], p[2]); uvs.push(j / R, i / (S - 1));
  }
  // Connect rings with CCW outward winding
  for (let i = 0; i < S - 1; i++) for (let j = 0; j < R; j++) {
    const jn = (j + 1) % R, a = i * R + j, b = i * R + jn, c = (i + 1) * R + jn, d = (i + 1) * R + j;
    idx.push(a, b, c, a, c, d);
  }
  // Rear cap (i=0, normal -Z) & front cap (i=S-1, normal +Z)
  const rcIdx = pos.length / 3, rs = stations[0];
  pos.push(0, (rs[1] + rs[2]) * 0.5, rs[0]); uvs.push(0.5, 0.5);
  for (let j = 0; j < R; j++) idx.push(rcIdx, (j + 1) % R, j);
  const fcIdx = pos.length / 3, fs = stations[S - 1], fOff = (S - 1) * R;
  pos.push(0, (fs[1] + fs[2]) * 0.5, fs[0]); uvs.push(0.5, 0.5);
  for (let j = 0; j < R; j++) idx.push(fcIdx, fOff + j, fOff + (j + 1) % R);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(idx); g.computeVertexNormals(); return g;
}

function createExtrudedProfile(points2D, width, bevelSize = 0.06, bevelSegs = 2) {
  const s = new THREE.Shape(); s.moveTo(points2D[0][0], points2D[0][1]);
  for (let i = 1; i < points2D.length; i++) s.lineTo(points2D[i][0], points2D[i][1]);
  s.closePath();
  const geo = new THREE.ExtrudeGeometry(s, {
    depth: Math.max(0.05, width - bevelSize * 2),
    bevelEnabled: bevelSize > 0, bevelThickness: bevelSize, bevelSize, bevelSegments: bevelSegs, curveSegments: 8,
  });
  geo.translate(0, 0, -(width - bevelSize * 2) * 0.5);
  geo.rotateY(-Math.PI * 0.5); geo.computeVertexNormals(); return geo;
}

function createPBRTextures(aniso) {
  const mk = (sz, fn) => { const c = document.createElement('canvas'); c.width = c.height = sz; fn(c.getContext('2d'), sz); return c; };
  // Carbon fiber twill
  const cfH = new Float32Array(128 * 128);
  const cfC = mk(128, (ctx, S) => { for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const d = (((x >> 2) + (y >> 2)) & 3) < 2; const v = d ? 38 : 22; ctx.fillStyle = `rgb(${v},${v + 2},${v + 6})`; ctx.fillRect(x, y, 1, 1); cfH[y * S + x] = d ? 0.72 : 0.30; } });
  const carbonMap = setSRGB(new THREE.CanvasTexture(cfC)), carbonNorm = heightToNormal(cfH, 128, 1.5);
  [carbonMap, carbonNorm].forEach(t => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(3, 3); t.anisotropy = aniso; });

  // Tire V-tread
  const trH = new Float32Array(128 * 128);
  const trC = mk(128, (ctx, S) => { for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const u = x / S, v = y / S, dm = Math.abs(u - 0.5); const gr = dm < 0.04 || Math.abs(dm - 0.22) < 0.025 || ((((v * 10 + dm * 2.8) % 1) < 0.16) && dm > 0.05 && dm < 0.44); const b = gr ? 12 : 30; ctx.fillStyle = `rgb(${b},${b},${b + 2})`; ctx.fillRect(x, y, 1, 1); trH[y * S + x] = gr ? 0.1 : 0.85; } });
  const tireMap = setSRGB(new THREE.CanvasTexture(trC)), tireNorm = heightToNormal(trH, 128, 2.2);
  [tireMap, tireNorm].forEach(t => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1, 3); t.anisotropy = aniso; });

  // Brake rotor
  const rotorMap = setSRGB(new THREE.CanvasTexture(mk(128, (ctx, S) => {
    ctx.fillStyle = '#8e96a0'; ctx.fillRect(0, 0, S, S); ctx.strokeStyle = '#68707a'; ctx.lineWidth = 2;
    for (let r = 20; r < 62; r += 4) { ctx.beginPath(); ctx.arc(64, 64, r, 0, Math.PI * 2); ctx.stroke(); }
    ctx.fillStyle = '#181c22';
    for (let a = 0; a < 12; a++) for (let r = 30; r <= 52; r += 11) { const ang = (a / 12) * Math.PI * 2; ctx.beginPath(); ctx.arc(64 + Math.cos(ang) * r, 64 + Math.sin(ang) * r, 2.2, 0, Math.PI * 2); ctx.fill(); }
  })));

  // Soft organic fabric micro-grain (ZERO zebra stripes on curved capsules!)
  const fbH = new Float32Array(64 * 64);
  for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) fbH[y * 64 + x] = fbm(x * 0.25, y * 0.25, 3) * 0.6;
  const fabricNorm = heightToNormal(fbH, 64, 0.55);

  // Subtle metallic paint flake normal
  const pkH = new Float32Array(128 * 128);
  for (let i = 0; i < 16384; i++) pkH[i] = hash2(i & 127, i >> 7) * 0.35;
  const paintFlakeNorm = heightToNormal(pkH, 128, 0.22);
  paintFlakeNorm.repeat.set(8, 8);

  // Bark & foliage PBR
  const bkH = new Float32Array(128 * 128);
  const barkMap = setSRGB(new THREE.CanvasTexture(mk(128, (ctx, S) => { for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const n = fbm((x / S) * 14, (y / S) * 4.5, 4); ctx.fillStyle = `rgb(${(52 + n * 52)|0},${(35 + n * 36)|0},${(24 + n * 22)|0})`; ctx.fillRect(x, y, 1, 1); bkH[y * S + x] = n; } })));
  const barkNorm = heightToNormal(bkH, 128, 2.5);
  [barkMap, barkNorm].forEach(t => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(2, 2); t.anisotropy = aniso; });

  const lfH = new Float32Array(128 * 128);
  const leafMap = setSRGB(new THREE.CanvasTexture(mk(128, (ctx, S) => {
    ctx.fillStyle = '#185430'; ctx.fillRect(0, 0, S, S);
    for (let i = 0; i < 420; i++) {
      const tone = hash2(i, 5.5); ctx.fillStyle = tone > 0.65 ? '#3ab862' : (tone > 0.3 ? '#25824a' : '#186038');
      ctx.save(); ctx.translate(hash2(i, 1.3) * S, hash2(i, 7.1) * S); ctx.rotate(hash2(i, 2.9) * Math.PI);
      ctx.beginPath(); ctx.ellipse(0, 0, 3 + hash2(i, 3.7) * 5, 2 + hash2(i, 9.1) * 3.5, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore();
    }
  })));
  for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) lfH[y * 128 + x] = fbm(x / 18, y / 18, 3);
  const leafNorm = heightToNormal(lfH, 128, 1.8);
  [leafMap, leafNorm].forEach(t => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(2, 2); });

  // Flammable 55-gal barrel sleeve texture
  const dmC = document.createElement('canvas'); dmC.width = 256; dmC.height = 128;
  const dmCtx = dmC.getContext('2d');
  dmCtx.fillStyle = '#d12028'; dmCtx.fillRect(0, 0, 256, 128);
  for (let i = 0; i < 160; i++) { dmCtx.fillStyle = i % 2 === 0 ? 'rgba(30,10,10,0.22)' : 'rgba(220,225,235,0.20)'; dmCtx.fillRect(hash2(i, 2.1) * 256, hash2(i, 4.7) * 128, 4, 2); }
  dmCtx.fillStyle = '#f8fafc'; dmCtx.fillRect(0, 40, 256, 48);
  dmCtx.fillStyle = '#fbbf24'; dmCtx.fillRect(0, 34, 256, 6); dmCtx.fillRect(0, 88, 256, 6);
  for (const cx of [64, 192]) {
    dmCtx.fillStyle = '#dc2626'; dmCtx.beginPath(); dmCtx.moveTo(cx, 46); dmCtx.lineTo(cx + 16, 64); dmCtx.lineTo(cx, 82); dmCtx.lineTo(cx - 16, 64); dmCtx.closePath(); dmCtx.fill();
    dmCtx.strokeStyle = '#0f172a'; dmCtx.lineWidth = 2; dmCtx.stroke();
    dmCtx.fillStyle = '#fef08a'; dmCtx.beginPath(); dmCtx.arc(cx, 66, 5, 0, Math.PI * 2); dmCtx.fill();
  }
  dmCtx.fillStyle = '#0f172a'; dmCtx.font = 'bold 15px monospace'; dmCtx.textAlign = 'center'; dmCtx.fillText('FLAMMABLE', 128, 69);
  const barrelMap = setSRGB(new THREE.CanvasTexture(dmC));

  // Police livery + Cyber Customs garage sign + Radiator grille mesh
  const pdC = document.createElement('canvas'); pdC.width = 256; pdC.height = 128;
  const pd = pdC.getContext('2d');
  pd.fillStyle = '#0e172a'; pd.fillRect(0, 0, 256, 128);
  pd.fillStyle = '#e8eef6'; pd.fillRect(68, 0, 120, 128);
  pd.fillStyle = '#0284c7'; pd.fillRect(0, 92, 256, 12);
  pd.fillStyle = '#f59e0b'; pd.beginPath(); pd.arc(128, 48, 16, 0, Math.PI * 2); pd.fill();
  pd.fillStyle = '#0e172a'; pd.font = 'bold 19px sans-serif'; pd.textAlign = 'center'; pd.fillText('ARGAN PD', 128, 82);
  const policeMap = setSRGB(new THREE.CanvasTexture(pdC));

  const gcC = document.createElement('canvas'); gcC.width = 512; gcC.height = 128;
  const gc = gcC.getContext('2d');
  gc.fillStyle = '#090d1a'; gc.fillRect(0, 0, 512, 128); gc.strokeStyle = '#ff007f'; gc.lineWidth = 8; gc.strokeRect(8, 8, 496, 112);
  gc.fillStyle = '#00f0ff'; gc.font = '900 48px sans-serif'; gc.textAlign = 'center'; gc.fillText('CYBER CUSTOMS', 256, 66);
  gc.fillStyle = '#ffbe0b'; gc.font = 'bold 22px monospace'; gc.fillText('REPAIR // REPAINT // RESPRAY', 256, 102);
  const garageSignMap = setSRGB(new THREE.CanvasTexture(gcC));

  const grC = mk(64, (ctx, S) => { ctx.fillStyle = '#0a0d14'; ctx.fillRect(0, 0, S, S); ctx.strokeStyle = '#334155'; ctx.lineWidth = 3; for (let y = 0; y < S; y += 8) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(S, y); ctx.stroke(); } for (let x = 0; x < S; x += 10) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, S); ctx.stroke(); } });
  const grilleMap = setSRGB(new THREE.CanvasTexture(grC)); grilleMap.wrapS = grilleMap.wrapT = THREE.RepeatWrapping; grilleMap.repeat.set(3, 1);

  return {
    carbonMat: new THREE.MeshStandardMaterial({ map: carbonMap, normalMap: carbonNorm, normalScale: new THREE.Vector2(0.55, 0.55), metalness: 0.42, roughness: 0.34, envMapIntensity: 1.0 }),
    tireMat: new THREE.MeshStandardMaterial({ map: tireMap, normalMap: tireNorm, normalScale: new THREE.Vector2(0.85, 0.85), roughness: 0.88, metalness: 0.08 }),
    alloyMat: new THREE.MeshStandardMaterial({ color: 0xdce6f2, metalness: 0.90, roughness: 0.20, envMapIntensity: 1.25 }),
    darkAlloyMat: new THREE.MeshStandardMaterial({ color: 0x2a3344, metalness: 0.86, roughness: 0.24, envMapIntensity: 1.1 }),
    chromeMat: new THREE.MeshStandardMaterial({ color: 0xf1f5f9, metalness: 0.96, roughness: 0.10, envMapIntensity: 1.4 }),
    titaniumMat: new THREE.MeshStandardMaterial({ color: 0x8292a6, metalness: 0.88, roughness: 0.28, envMapIntensity: 1.15 }),
    grilleMat: new THREE.MeshStandardMaterial({ map: grilleMap, metalness: 0.65, roughness: 0.42 }),
    caliperRedMat: new THREE.MeshStandardMaterial({ color: 0xe11d48, metalness: 0.35, roughness: 0.30 }),
    caliperCyanMat: new THREE.MeshStandardMaterial({ color: 0x06b6d4, metalness: 0.35, roughness: 0.30 }),
    rotorMat: new THREE.MeshStandardMaterial({ map: rotorMap, metalness: 0.86, roughness: 0.32 }),
    glassTintMat: new THREE.MeshPhysicalMaterial({ color: 0x0c1930, metalness: 0.12, roughness: 0.07, clearcoat: 1.0, clearcoatRoughness: 0.05, envMapIntensity: 1.5, transparent: true, opacity: 0.86 }),
    interiorMat: new THREE.MeshStandardMaterial({ color: 0x161a24, roughness: 0.82, metalness: 0.08 }),
    darkSteelMat: new THREE.MeshStandardMaterial({ color: 0x1e273a, roughness: 0.36, metalness: 0.78, envMapIntensity: 1.05 }),
    policeLiveryMat: new THREE.MeshPhysicalMaterial({ map: policeMap, clearcoat: 0.9, clearcoatRoughness: 0.09, metalness: 0.45, roughness: 0.24, envMapIntensity: 1.15 }),
    barkMat: new THREE.MeshStandardMaterial({ map: barkMap, normalMap: barkNorm, normalScale: new THREE.Vector2(1.0, 1.0), roughness: 0.92, metalness: 0.02 }),
    leafMats: [0x3bd06e, 0x26a656, 0x4ec968].map(c => new THREE.MeshStandardMaterial({ color: c, map: leafMap, normalMap: leafNorm, normalScale: new THREE.Vector2(0.85, 0.85), roughness: 0.72, metalness: 0.02 })),
    barrelSleeveMat: new THREE.MeshStandardMaterial({ map: barrelMap, emissiveMap: barrelMap, emissive: new THREE.Color(0xffffff), emissiveIntensity: 0.22, metalness: 0.42, roughness: 0.42 }),
    garageSignMat: new THREE.MeshBasicMaterial({ map: garageSignMap }),
    fabricNorm, hlEmitMat: new THREE.MeshBasicMaterial({ color: 0xfff8e2 }), drlEmitMat: new THREE.MeshBasicMaterial({ color: 0xc2f6ff }),
    tlEmitMat: new THREE.MeshBasicMaterial({ color: 0xff1638 }), amberEmitMat: new THREE.MeshBasicMaterial({ color: 0xffa622 }),
    invisibleMat: new THREE.MeshBasicMaterial({ visible: false }),
    makeCarPaintMat: hex => new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(hex), normalMap: paintFlakeNorm, normalScale: new THREE.Vector2(0.14, 0.14),
      metalness: 0.56, roughness: 0.26, clearcoat: 1.0, clearcoatRoughness: 0.07, envMapIntensity: 1.15,
    }),
  };
}

function buildGeometryCache() {
  const mkTire = (R, W) => {
    const hw = W * 0.5, ir = R * 0.62;
    const g = new THREE.LatheGeometry([
      new THREE.Vector2(ir, -hw * 0.86), new THREE.Vector2(R * 0.85, -hw), new THREE.Vector2(R * 0.98, -hw * 0.82),
      new THREE.Vector2(R, -hw * 0.44), new THREE.Vector2(R, hw * 0.44), new THREE.Vector2(R * 0.98, hw * 0.82),
      new THREE.Vector2(R * 0.85, hw), new THREE.Vector2(ir, hw * 0.86), new THREE.Vector2(ir, -hw * 0.86),
    ], 20); g.rotateZ(Math.PI * 0.5); return g;
  };
  const mkRim = (R, W) => {
    const hw = W * 0.44, ir = R * 0.62;
    const g = new THREE.LatheGeometry([
      new THREE.Vector2(ir * 0.78, -hw), new THREE.Vector2(ir, -hw), new THREE.Vector2(ir, hw),
      new THREE.Vector2(ir * 0.9, hw), new THREE.Vector2(ir * 0.82, hw * 0.4), new THREE.Vector2(ir * 0.78, -hw * 0.5),
    ], 18); g.rotateZ(Math.PI * 0.5); return g;
  };
  const rotorDisc = new THREE.CylinderGeometry(0.22, 0.22, 0.04, 16); rotorDisc.rotateZ(Math.PI * 0.5);

  // LOFTED SCULPTED CAR BODIES (curved tumblehome, tapered nose, flared haunches!)
  const superBody = createLoftedBody([
    [-2.30, 0.36, 0.88, 0.88, 1.00, 0.84], [-1.90, 0.32, 0.96, 1.02, 1.12, 0.94],
    [-1.25, 0.30, 0.95, 1.05, 1.14, 0.96], [0.00, 0.30, 0.86, 0.98, 1.04, 0.90],
    [1.10, 0.30, 0.86, 1.03, 1.10, 0.94], [1.75, 0.30, 0.74, 1.00, 1.06, 0.88],
    [2.28, 0.30, 0.54, 0.84, 0.90, 0.74],
  ]);
  const superCanopy = createLoftedBody([
    [-1.40, 0.82, 0.98, 0.78, 0.82, 0.62], [-0.45, 0.84, 1.29, 0.84, 0.86, 0.68],
    [0.35, 0.82, 1.24, 0.84, 0.86, 0.68], [1.08, 0.78, 0.86, 0.80, 0.82, 0.68],
  ]);
  const muscleBody = createLoftedBody([
    [-2.34, 0.38, 0.92, 0.96, 1.06, 0.94], [-1.50, 0.36, 0.99, 1.06, 1.14, 1.02],
    [0.00, 0.36, 0.95, 1.02, 1.08, 0.96], [1.20, 0.36, 0.97, 1.05, 1.12, 1.00],
    [2.12, 0.36, 0.86, 1.00, 1.06, 0.96], [2.36, 0.38, 0.74, 0.94, 0.98, 0.88],
  ]);
  const muscleCanopy = createLoftedBody([
    [-1.56, 0.90, 1.02, 0.84, 0.88, 0.72], [-0.55, 0.92, 1.38, 0.88, 0.90, 0.76],
    [0.25, 0.92, 1.38, 0.88, 0.90, 0.76], [0.78, 0.90, 0.98, 0.84, 0.86, 0.74],
  ]);
  const policeBody = createLoftedBody([
    [-2.36, 0.36, 0.90, 0.96, 1.05, 0.94], [-1.60, 0.34, 0.96, 1.04, 1.10, 0.98],
    [0.00, 0.34, 0.94, 1.02, 1.08, 0.96], [1.40, 0.34, 0.93, 1.03, 1.09, 0.97],
    [2.28, 0.36, 0.74, 0.94, 0.98, 0.88],
  ]);
  const policeCanopy = createLoftedBody([
    [-1.40, 0.88, 1.04, 0.86, 0.88, 0.74], [-0.65, 0.90, 1.41, 0.90, 0.92, 0.78],
    [0.42, 0.90, 1.40, 0.90, 0.92, 0.78], [0.95, 0.88, 0.98, 0.86, 0.88, 0.74],
  ]);
  const suvBody = createLoftedBody([
    [-2.42, 0.44, 1.22, 1.06, 1.15, 1.04], [-1.45, 0.42, 1.28, 1.12, 1.20, 1.10],
    [0.95, 0.42, 1.26, 1.12, 1.19, 1.08], [2.10, 0.44, 1.14, 1.08, 1.14, 1.04],
    [2.44, 0.46, 1.02, 1.02, 1.08, 0.96],
  ]);
  const suvCanopy = createLoftedBody([
    [-2.12, 1.18, 1.84, 1.00, 1.02, 0.90], [-1.55, 1.18, 1.90, 1.02, 1.03, 0.92],
    [0.62, 1.18, 1.88, 1.02, 1.03, 0.90], [1.14, 1.16, 1.24, 0.98, 0.99, 0.90],
  ]);
  const tankHull = createExtrudedProfile([[-2.45, 0.40], [2.52, 0.40], [2.62, 0.72], [1.85, 1.12], [-2.18, 1.12], [-2.52, 0.78]], 2.68, 0.08, 2);
  const tankTurret = createExtrudedProfile([[-1.25, 1.08], [1.08, 1.08], [0.78, 1.66], [-0.95, 1.66]], 1.82, 0.08, 2);
  const tankBarrel = new THREE.LatheGeometry([
    new THREE.Vector2(0.08, 0), new THREE.Vector2(0.18, 0), new THREE.Vector2(0.17, 1.1), new THREE.Vector2(0.24, 1.25),
    new THREE.Vector2(0.24, 1.95), new THREE.Vector2(0.16, 2.08), new THREE.Vector2(0.14, 3.2), new THREE.Vector2(0.21, 3.25), new THREE.Vector2(0.21, 3.55), new THREE.Vector2(0.10, 3.55),
  ], 14); tankBarrel.rotateX(Math.PI * 0.5);
  const bikeBody = createExtrudedProfile([[-1.12, 0.78], [-0.55, 0.54], [0.35, 0.54], [0.95, 0.76], [1.14, 1.08], [0.64, 1.26], [0.38, 1.06], [0.02, 1.12], [-0.34, 0.88], [-0.98, 1.04]], 0.58, 0.06, 2);
  const bikeWindshield = createExtrudedProfile([[0.62, 1.18], [1.08, 1.02], [0.78, 1.44], [0.56, 1.32]], 0.42, 0.03, 2);
  const exhaustTip = new THREE.LatheGeometry([new THREE.Vector2(0.06, 0), new THREE.Vector2(0.075, 0), new THREE.Vector2(0.088, 0.24), new THREE.Vector2(0.065, 0.24)], 12); exhaustTip.rotateX(Math.PI * 0.5);
  const wheelArch = new THREE.TorusGeometry(0.49, 0.075, 6, 14, Math.PI); wheelArch.rotateY(Math.PI * 0.5);

  const lampPole = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(0,0,0), new THREE.Vector3(0,4.4,0), new THREE.Vector3(-0.08,5.55,0), new THREE.Vector3(-0.42,6.18,0), new THREE.Vector3(-0.88,6.26,0)]), 16, 0.105, 8, false);
  const lampBase = new THREE.LatheGeometry([new THREE.Vector2(0,0), new THREE.Vector2(0.32,0), new THREE.Vector2(0.30,0.18), new THREE.Vector2(0.22,0.28), new THREE.Vector2(0.18,0.92), new THREE.Vector2(0.11,1.12)], 10);
  const trunkGeo = new THREE.LatheGeometry([new THREE.Vector2(0.68,0), new THREE.Vector2(0.46,0.55), new THREE.Vector2(0.36,1.65), new THREE.Vector2(0.30,2.85), new THREE.Vector2(0.24,3.65)], 10);
  const mkBlob = (r, s) => { const g = new THREE.IcosahedronGeometry(r, 1), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const vx = p.getX(i), vy = p.getY(i), vz = p.getZ(i), n = 0.84 + 0.30 * hash2(vx * 1.7 + s, vy * 2.1 + vz * 1.3); p.setXYZ(i, vx * n, vy * n * 0.80, vz * n); } g.computeVertexNormals(); return g; };
  const satPts = []; for (let i = 0; i <= 8; i++) { const t = i / 8; satPts.push(new THREE.Vector2(t * 1.65, t * t * 0.55)); }
  const heliBody = createLoftedBody([[-2.6,-0.32,0.68,0.45,0.60,0.45],[-1.1,-0.78,1.02,0.96,1.16,0.88],[1.1,-0.76,0.98,0.96,1.12,0.86],[2.3,-0.52,0.56,0.72,0.84,0.64],[2.95,-0.16,0.12,0.30,0.34,0.26]]);
  const heliCanopy = createLoftedBody([[0.58,-0.02,0.90,0.78,0.88,0.66],[1.72,-0.14,0.64,0.72,0.80,0.60],[2.72,-0.16,0.16,0.38,0.42,0.32]]);

  return {
    carTire: mkTire(0.43, 0.34), carRim: mkRim(0.43, 0.34), suvTire: mkTire(0.49, 0.40), suvRim: mkRim(0.49, 0.40),
    bikeTire: mkTire(0.42, 0.22), bikeRim: mkRim(0.42, 0.22), rotorDisc, caliperGeo: new THREE.BoxGeometry(0.10, 0.20, 0.14),
    superBody, superCanopy, muscleBody, muscleCanopy, policeBody, policeCanopy, suvBody, suvCanopy,
    tankHull, tankTurret, tankBarrel, bikeBody, bikeWindshield, exhaustTip, wheelArch,
    lampPole, lampBase, trunkGeo, foliageBlobs: [mkBlob(1.75, 1.1), mkBlob(1.45, 3.7), mkBlob(1.25, 6.9)],
    barrelSleeve: new THREE.CylinderGeometry(0.64, 0.64, 1.62, 20, 1, true), barrelCap: new THREE.CylinderGeometry(0.64, 0.64, 0.08, 20),
    barrelRing: new THREE.TorusGeometry(0.648, 0.036, 6, 20),
    satDish: new THREE.LatheGeometry(satPts, 16),
    waterTank: new THREE.LatheGeometry([new THREE.Vector2(0,0), new THREE.Vector2(1.45,0), new THREE.Vector2(1.45,2.3), new THREE.Vector2(1.58,2.35), new THREE.Vector2(0,3.25)], 16),
    heliBody, heliCanopy,
    // Stylized cyber humanoid torso (tapered chest-to-waist), limbs, wrap-around visor
    charChest: new THREE.CylinderGeometry(0.29, 0.21, 0.62, 10),
    charPelvis: new THREE.CylinderGeometry(0.21, 0.20, 0.22, 10),
    charLimb: new THREE.CapsuleGeometry(0.10, 0.48, 5, 10),
    charArm: new THREE.CapsuleGeometry(0.075, 0.36, 4, 8),
    charHead: new THREE.SphereGeometry(0.21, 14, 12),
    charVisor: new THREE.CylinderGeometry(0.218, 0.212, 0.082, 16, 1, true, -0.95, 1.9),
    charBoot: new THREE.BoxGeometry(0.21, 0.14, 0.34),
  };
}

function decorateWheel(tireMesh, pivotGroup, geo, pbr, spec) {
  tireMesh.geometry = spec.isBike ? geo.bikeTire : (spec.isSuv ? geo.suvTire : geo.carTire);
  tireMesh.material = pbr.tireMat;
  pivotGroup.children.forEach(ch => { if (ch !== tireMesh && ch.isMesh && ch.geometry && ch.geometry.type === 'CylinderGeometry') ch.visible = false; });
  const rimHolder = new THREE.Group();
  const rGeo = spec.isBike ? geo.bikeRim : (spec.isSuv ? geo.suvRim : geo.carRim);
  rimHolder.add(new THREE.Mesh(rGeo, spec.isBike ? pbr.makeCarPaintMat(spec.accentHex) : (spec.darkRim ? pbr.darkAlloyMat : pbr.alloyMat)));
  const n = spec.spokes || 5, sg = new THREE.BoxGeometry(0.055, spec.isSuv ? 0.56 : 0.48, 0.045), sm = spec.darkRim ? pbr.darkAlloyMat : pbr.alloyMat;
  for (let i = 0; i < n; i++) { const sp = new THREE.Mesh(sg, sm); sp.rotation.x = (i / n) * Math.PI * 2; sp.position.x = spec.side * (spec.isBike ? 0 : 0.065); rimHolder.add(sp); }
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.09, 10), pbr.chromeMat); hub.rotation.z = Math.PI * 0.5; hub.position.x = spec.side * (spec.isBike ? 0.06 : 0.11);
  const rot = new THREE.Mesh(geo.rotorDisc, pbr.rotorMat); rot.position.x = spec.side * -0.02;
  rimHolder.add(hub, rot); tireMesh.add(rimHolder);
  const cal = new THREE.Mesh(geo.caliperGeo, spec.isPolice ? pbr.caliperCyanMat : pbr.caliperRedMat);
  cal.position.set(spec.side * 0.01, 0.08, spec.isFront ? -0.15 : 0.15); pivotGroup.add(cal);
}

function addWheelArches(rig, geo, mat, xOff, y, zF, zR, scale = 1.0) {
  for (const sx of [-1, 1]) for (const wz of [zF, zR]) {
    const a = new THREE.Mesh(geo.wheelArch, mat); a.position.set(sx * xOff, y, wz); a.scale.set(0.75, scale * 0.90, scale); rig.add(a);
  }
}

function upgradeVehicleGroup(group, pbr, geo, syncList) {
  if (group.userData.__pbrUpgraded) return false;
  let chassis = null, isBike = false, isSuv = false, isMuscle = false, isPolice = false, isTank = false, sirenLeft = null, sirenRight = null;
  const wheelPivots = [];
  for (const ch of group.children) {
    if (ch.isMesh && ch.geometry && ch.geometry.type === 'BoxGeometry' && ch.geometry.parameters) {
      const p = ch.geometry.parameters;
      if (Math.abs(p.width - 0.62) < 0.05 && Math.abs(p.depth - 2.35) < 0.08) { chassis = ch; isBike = true; }
      else if (Math.abs(p.width - 2.25) < 0.08 && Math.abs(p.depth - 4.7) < 0.1) chassis = ch;
      else if (Math.abs(p.width - 2.45) < 0.08 && Math.abs(p.depth - 4.95) < 0.1) { chassis = ch; isSuv = true; }
      else if (Math.abs(p.width - 0.68) < 0.04 && Math.abs(p.depth - 0.85) < 0.04) isMuscle = true;
      else if (Math.abs(p.width - 0.55) < 0.04 && Math.abs(p.depth - 0.32) < 0.04) { isPolice = true; if (ch.position.x < 0) sirenLeft = ch; else sirenRight = ch; }
    } else if (ch.isMesh && ch.geometry && ch.geometry.type === 'CylinderGeometry' && ch.geometry.parameters && Math.abs(ch.geometry.parameters.height - 3.5) < 0.1) isTank = true;
    else if (ch.isGroup && ch.children.some(wc => wc.isMesh && wc.geometry && wc.geometry.type === 'CylinderGeometry')) wheelPivots.push(ch);
  }
  if (!chassis || wheelPivots.length < 2) return false;
  group.userData.__pbrUpgraded = true;

  const origBodyMat = chassis.material, origColor = (origBodyMat && origBodyMat.color) ? origBodyMat.color.getHex() : 0x00f0ff;
  for (const ch of group.children) if (!wheelPivots.includes(ch)) ch.visible = false;
  const paintMat = isPolice ? (isTank ? new THREE.MeshStandardMaterial({ color: 0x454f40, roughness: 0.68, metalness: 0.34 }) : pbr.policeLiveryMat) : pbr.makeCarPaintMat(origColor);
  const rig = new THREE.Group(); rig.name = '__pbr_veh_rig';

  if (isBike) {
    const body = new THREE.Mesh(geo.bikeBody, paintMat); body.castShadow = true;
    const screen = new THREE.Mesh(geo.bikeWindshield, pbr.glassTintMat);
    const frameL = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 1.15, 6), pbr.titaniumMat); frameL.rotation.x = 0.78; frameL.position.set(-0.22, 0.72, 0.18);
    const frameR = frameL.clone(); frameR.position.x = 0.22;
    const forkL = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.032, 0.92, 8), pbr.chromeMat); forkL.rotation.x = -0.34; forkL.position.set(-0.15, 0.80, 0.78);
    const forkR = forkL.clone(); forkR.position.x = 0.15;
    const bar = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(-0.38,1.12,0.44), new THREE.Vector3(-0.16,1.18,0.56), new THREE.Vector3(0.16,1.18,0.56), new THREE.Vector3(0.38,1.12,0.44)]), 10, 0.024, 6, false), pbr.darkSteelMat);
    const exL = new THREE.Mesh(geo.exhaustTip, pbr.titaniumMat); exL.position.set(-0.20, 0.72, -1.16);
    const exR = exL.clone(); exR.position.x = 0.20;
    const hl = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.08, 12), pbr.hlEmitMat); hl.rotation.x = Math.PI * 0.5; hl.position.set(0, 1.00, 1.17);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.08, 0.07), pbr.tlEmitMat); tl.position.set(0, 0.96, -1.14);
    const suitMat = new THREE.MeshStandardMaterial({ color: 0x1e283c, normalMap: pbr.fabricNorm, normalScale: new THREE.Vector2(0.15, 0.15), roughness: 0.62, metalness: 0.22 });
    const rTorso = new THREE.Mesh(new THREE.CapsuleGeometry(0.19, 0.36, 5, 10), suitMat); rTorso.position.set(0, 1.38, -0.14); rTorso.rotation.x = 0.56;
    const rTrim = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.38, 0.04), new THREE.MeshBasicMaterial({ color: origColor })); rTrim.position.set(0, 1.44, -0.34); rTrim.rotation.x = 0.56;
    const rHead = new THREE.Mesh(new THREE.SphereGeometry(0.21, 14, 12), paintMat); rHead.scale.set(0.94, 1.02, 1.14); rHead.position.set(0, 1.76, 0.10);
    const visor = new THREE.Mesh(geo.charVisor, pbr.glassTintMat); visor.position.set(0, 1.76, 0.14); visor.scale.setScalar(1.06);
    const armL = new THREE.Mesh(new THREE.CapsuleGeometry(0.065, 0.42, 4, 8), suitMat); armL.position.set(-0.28, 1.30, 0.24); armL.rotation.set(1.08, 0, -0.22);
    const armR = armL.clone(); armR.position.x = 0.28; armR.rotation.z = 0.22;
    const legL = new THREE.Mesh(new THREE.CapsuleGeometry(0.085, 0.44, 4, 8), suitMat); legL.position.set(-0.24, 0.90, -0.28); legL.rotation.x = -0.35;
    const legR = legL.clone(); legR.position.x = 0.24;
    rig.add(body, screen, frameL, frameR, forkL, forkR, bar, exL, exR, hl, tl, rTorso, rTrim, rHead, visor, armL, armR, legL, legR);
    wheelPivots.forEach(wp => { const t = wp.children.find(c => c.isMesh && c.geometry.type === 'CylinderGeometry'); if (t) decorateWheel(t, wp, geo, pbr, { isBike: true, isSuv: false, isFront: wp.position.z > 0, side: 1, accentHex: origColor, spokes: 6 }); });
    syncList.push({ type: 'paint', src: origBodyMat, dst: paintMat });
  } else if (isTank) {
    const hull = new THREE.Mesh(geo.tankHull, paintMat); hull.castShadow = true;
    const turret = new THREE.Mesh(geo.tankTurret, paintMat); turret.castShadow = true;
    const barrel = new THREE.Mesh(geo.tankBarrel, pbr.darkSteelMat); barrel.position.set(0, 1.36, 0.85);
    const skL = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.54, 4.7), pbr.darkSteelMat); skL.position.set(-1.32, 0.58, 0);
    const skR = skL.clone(); skR.position.x = 1.32;
    const hatch = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 0.14, 12), pbr.titaniumMat); hatch.position.set(0.3, 1.72, -0.2);
    const hlL = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.12, 0.08), pbr.hlEmitMat); hlL.position.set(-0.92, 0.78, 2.58);
    const hlR = hlL.clone(); hlR.position.x = 0.92;
    rig.add(hull, turret, barrel, skL, skR, hatch, hlL, hlR);
    wheelPivots.forEach(wp => { const t = wp.children.find(c => c.isMesh && c.geometry.type === 'CylinderGeometry'); if (t) decorateWheel(t, wp, geo, pbr, { isBike: false, isSuv: true, isFront: wp.position.z > 0, side: wp.position.x < 0 ? -1 : 1, darkRim: true, spokes: 5, isPolice: true }); });
  } else if (isSuv) {
    const body = new THREE.Mesh(geo.suvBody, paintMat); body.castShadow = true;
    const canopy = new THREE.Mesh(geo.suvCanopy, pbr.glassTintMat);
    const grille = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.38, 0.10), pbr.grilleMat); grille.position.set(0, 0.78, 2.46);
    const skid = new THREE.Mesh(new THREE.BoxGeometry(1.68, 0.18, 0.18), pbr.titaniumMat); skid.position.set(0, 0.48, 2.44);
    const bull = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(-0.88,0.52,2.54), new THREE.Vector3(-0.80,1.02,2.60), new THREE.Vector3(0.80,1.02,2.60), new THREE.Vector3(0.88,0.52,2.54)]), 12, 0.055, 6, false), pbr.darkSteelMat);
    const rackL = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.12, 2.3), pbr.darkSteelMat); rackL.position.set(-0.78, 1.94, -0.58);
    const rackR = rackL.clone(); rackR.position.x = 0.78;
    const roofLed = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.10, 0.18), isPolice ? pbr.tlEmitMat : pbr.drlEmitMat); roofLed.position.set(0, 1.95, 0.62);
    const spare = new THREE.Mesh(geo.suvTire, pbr.tireMat); spare.position.set(0, 1.00, -2.50); spare.rotation.y = Math.PI * 0.5;
    const hlL = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.16, 0.10), pbr.hlEmitMat); hlL.position.set(-0.84, 0.84, 2.46);
    const hlR = hlL.clone(); hlR.position.x = 0.84;
    const fogL = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.10, 0.10), pbr.amberEmitMat); fogL.position.set(-0.86, 0.56, 2.45);
    const fogR = fogL.clone(); fogR.position.x = 0.86;
    const tlBar = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.14, 0.10), pbr.tlEmitMat); tlBar.position.set(0, 0.94, -2.44);
    addWheelArches(rig, geo, pbr.darkSteelMat, 1.13, 0.42, 1.44, -1.44, 1.04);
    rig.add(body, canopy, grille, skid, bull, rackL, rackR, roofLed, spare, hlL, hlR, fogL, fogR, tlBar);
    wheelPivots.forEach(wp => { const t = wp.children.find(c => c.isMesh && c.geometry.type === 'CylinderGeometry'); if (t) decorateWheel(t, wp, geo, pbr, { isBike: false, isSuv: true, isFront: wp.position.z > 0, side: wp.position.x < 0 ? -1 : 1, darkRim: isPolice, spokes: 6, isPolice }); });
    if (!isPolice) syncList.push({ type: 'paint', src: origBodyMat, dst: paintMat });
  } else if (isPolice) {
    const body = new THREE.Mesh(geo.policeBody, paintMat); body.castShadow = true;
    const canopy = new THREE.Mesh(geo.policeCanopy, pbr.glassTintMat);
    const grille = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.24, 0.10), pbr.grilleMat); grille.position.set(0, 0.58, 2.31);
    const bull = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(-0.74,0.44,2.38), new THREE.Vector3(-0.68,0.82,2.44), new THREE.Vector3(0.68,0.82,2.44), new THREE.Vector3(0.74,0.44,2.38)]), 10, 0.048, 6, false), pbr.darkSteelMat);
    const wing = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.07, 0.30), pbr.darkSteelMat); wing.position.set(0, 1.06, -2.14);
    const antL = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.016, 1.25, 5), pbr.titaniumMat); antL.position.set(-0.62, 1.48, -1.78);
    const antR = antL.clone(); antR.position.x = 0.62;
    const hlL = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.13, 0.10), pbr.hlEmitMat); hlL.position.set(-0.74, 0.62, 2.31);
    const hlR = hlL.clone(); hlR.position.x = 0.74;
    const tlBar = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.12, 0.10), pbr.tlEmitMat); tlBar.position.set(0, 0.74, -2.35);
    const barBase = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.08, 0.34), pbr.darkSteelMat); barBase.position.set(0, 1.45, -0.05);
    const ledLMat = new THREE.MeshBasicMaterial({ color: 0xff1133 }), ledRMat = new THREE.MeshBasicMaterial({ color: 0x1144ff });
    const ledL = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.13, 0.28), ledLMat); ledL.position.set(-0.42, 1.52, -0.05);
    const ledR = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.13, 0.28), ledRMat); ledR.position.set(0.42, 1.52, -0.05);
    const ledC = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.11, 0.24), pbr.hlEmitMat); ledC.position.set(0, 1.51, -0.05);
    addWheelArches(rig, geo, pbr.darkSteelMat, 1.04, 0.36, 1.44, -1.44, 0.95);
    rig.add(body, canopy, grille, bull, wing, antL, antR, hlL, hlR, tlBar, barBase, ledL, ledR, ledC);
    if (sirenLeft && sirenRight) syncList.push({ type: 'siren', srcL: sirenLeft.material, dstL: ledLMat, srcR: sirenRight.material, dstR: ledRMat });
    wheelPivots.forEach(wp => { const t = wp.children.find(c => c.isMesh && c.geometry.type === 'CylinderGeometry'); if (t) decorateWheel(t, wp, geo, pbr, { isBike: false, isSuv: false, isFront: wp.position.z > 0, side: wp.position.x < 0 ? -1 : 1, darkRim: true, spokes: 5, isPolice: true }); });
  } else if (isMuscle) {
    const body = new THREE.Mesh(geo.muscleBody, paintMat); body.castShadow = true;
    const canopy = new THREE.Mesh(geo.muscleCanopy, pbr.glassTintMat);
    const interior = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.40, 1.25), pbr.interiorMat); interior.position.set(0, 0.98, -0.35);
    const grille = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.22, 0.10), pbr.grilleMat); grille.position.set(0, 0.62, 2.38);
    // Chrome V8 supercharger scoop with twin recessed dark intake bores
    const blower = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.26, 0.80), pbr.chromeMat); blower.position.set(0, 1.09, 1.22);
    const boreL = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.10, 12), pbr.caliperRedMat); boreL.rotation.x = Math.PI * 0.5; boreL.position.set(-0.15, 1.12, 1.62);
    const boreR = boreL.clone(); boreR.position.x = 0.15;
    for (let i = 0; i < 4; i++) { const lv = new THREE.Mesh(new THREE.BoxGeometry(1.50, 0.04, 0.15), pbr.darkSteelMat); lv.position.set(0, 1.28 - i * 0.085, -0.78 - i * 0.20); lv.rotation.x = 0.35; rig.add(lv); }
    const fBmp = new THREE.Mesh(new THREE.BoxGeometry(2.18, 0.14, 0.18), pbr.chromeMat); fBmp.position.set(0, 0.42, 2.38);
    const rBmp = fBmp.clone(); rBmp.position.z = -2.36;
    const exL = new THREE.Mesh(geo.exhaustTip, pbr.chromeMat); exL.position.set(-1.12, 0.40, -0.5); exL.rotation.y = -Math.PI * 0.42;
    const exR = exL.clone(); exR.position.x = 1.12; exR.rotation.y = Math.PI * 0.42;
    for (const sx of [-0.80, -0.54, 0.54, 0.80]) { const hl = new THREE.Mesh(new THREE.CylinderGeometry(0.10, 0.10, 0.10, 12), pbr.hlEmitMat); hl.rotation.x = Math.PI * 0.5; hl.position.set(sx, 0.62, 2.41); rig.add(hl); }
    for (const sx of [-0.82, -0.64, -0.46, 0.46, 0.64, 0.82]) { const tl = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.20, 0.09), pbr.tlEmitMat); tl.position.set(sx, 0.72, -2.36); rig.add(tl); }
    addWheelArches(rig, geo, pbr.darkSteelMat, 1.06, 0.38, 1.44, -1.44, 0.96);
    rig.add(body, canopy, interior, grille, blower, boreL, boreR, fBmp, rBmp, exL, exR);
    wheelPivots.forEach(wp => { const t = wp.children.find(c => c.isMesh && c.geometry.type === 'CylinderGeometry'); if (t) decorateWheel(t, wp, geo, pbr, { isBike: false, isSuv: false, isFront: wp.position.z > 0, side: wp.position.x < 0 ? -1 : 1, darkRim: false, spokes: 5 }); });
    syncList.push({ type: 'paint', src: origBodyMat, dst: paintMat });
  } else {
    // Lofted Supercar with recessed grille, DRL blades, carbon aero, gooseneck wing & wheel arches
    const body = new THREE.Mesh(geo.superBody, paintMat); body.castShadow = true;
    const canopy = new THREE.Mesh(geo.superCanopy, pbr.glassTintMat);
    const interior = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.34, 1.25), pbr.interiorMat); interior.position.set(0, 0.86, -0.22);
    const grille = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.16, 0.10), pbr.grilleMat); grille.position.set(0, 0.42, 2.28);
    const splitter = new THREE.Mesh(new THREE.BoxGeometry(2.12, 0.06, 0.48), pbr.carbonMat); splitter.position.set(0, 0.31, 2.16);
    const skirtL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.10, 2.25), pbr.carbonMat); skirtL.position.set(-1.08, 0.32, 0);
    const skirtR = skirtL.clone(); skirtR.position.x = 1.08;
    const diff = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.22, 0.24), pbr.carbonMat); diff.position.set(0, 0.42, -2.28);
    const wing = new THREE.Mesh(new THREE.BoxGeometry(2.18, 0.07, 0.44), pbr.carbonMat); wing.position.set(0, 1.24, -2.14); wing.rotation.x = 0.10;
    const strutL = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.38, 0.24), pbr.darkSteelMat); strutL.position.set(-0.55, 1.04, -2.02);
    const strutR = strutL.clone(); strutR.position.x = 0.55;
    const endL = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.24, 0.52), paintMat); endL.position.set(-1.10, 1.24, -2.14);
    const endR = endL.clone(); endR.position.x = 1.10;
    for (const ex of [-0.52, -0.34, 0.34, 0.52]) { const tip = new THREE.Mesh(geo.exhaustTip, pbr.titaniumMat); tip.position.set(ex, 0.44, -2.42); rig.add(tip); }
    const mirL = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.09, 0.16), pbr.carbonMat); mirL.position.set(-1.06, 0.90, 0.58);
    const mirR = mirL.clone(); mirR.position.x = 1.06;
    const hlL = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.08, 0.12), pbr.drlEmitMat); hlL.position.set(-0.64, 0.58, 2.26); hlL.rotation.y = 0.22;
    const hlR = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.08, 0.12), pbr.drlEmitMat); hlR.position.set(0.64, 0.58, 2.26); hlR.rotation.y = -0.22;
    const tlBar = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.09, 0.09), pbr.tlEmitMat); tlBar.position.set(0, 0.78, -2.31);
    const uGlow = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.04, 3.5), new THREE.MeshBasicMaterial({ color: origColor })); uGlow.position.set(0, 0.18, 0);
    addWheelArches(rig, geo, pbr.carbonMat, 1.02, 0.32, 1.44, -1.44, 0.92);
    rig.add(body, canopy, interior, grille, splitter, skirtL, skirtR, diff, wing, strutL, strutR, endL, endR, mirL, mirR, hlL, hlR, tlBar, uGlow);
    wheelPivots.forEach(wp => { const t = wp.children.find(c => c.isMesh && c.geometry.type === 'CylinderGeometry'); if (t) decorateWheel(t, wp, geo, pbr, { isBike: false, isSuv: false, isFront: wp.position.z > 0, side: wp.position.x < 0 ? -1 : 1, darkRim: false, spokes: 10 }); });
    syncList.push({ type: 'paint', src: origBodyMat, dst: paintMat });
  }
  group.add(rig); return true;
}

function upgradeCharacterGroup(group, pbr, geo) {
  if (group.userData.__pbrUpgraded) return false;
  let torso = null, head = null, gun = null; const legs = [];
  for (const ch of group.children) {
    if (!ch.isMesh || !ch.geometry || ch.geometry.type !== 'BoxGeometry' || !ch.geometry.parameters) continue;
    const p = ch.geometry.parameters;
    if (Math.abs(p.width - 0.68) < 0.04 && Math.abs(p.height - 0.82) < 0.04) torso = ch;
    else if (Math.abs(p.width - 0.28) < 0.04 && Math.abs(p.height - 0.85) < 0.04) legs.push(ch);
    else if (Math.abs(p.width - 0.44) < 0.04 && Math.abs(p.height - 0.44) < 0.04) head = ch;
    else if (Math.abs(p.width - 0.14) < 0.03 && Math.abs(p.depth - 0.55) < 0.04) gun = ch;
  }
  if (!torso || legs.length < 2) return false;
  group.userData.__pbrUpgraded = true;
  const isPlayer = group.scale.x > 1.04, shirtHex = (torso.material && torso.material.color) ? torso.material.color.getHex() : 0xff007f;
  const jacketMat = new THREE.MeshStandardMaterial({ color: shirtHex, normalMap: pbr.fabricNorm, normalScale: new THREE.Vector2(0.16, 0.16), roughness: 0.48, metalness: isPlayer ? 0.22 : 0.10 });
  const vestMat = new THREE.MeshStandardMaterial({ color: 0x161c2c, roughness: 0.58, metalness: 0.34 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: 0x1c2536, normalMap: pbr.fabricNorm, normalScale: new THREE.Vector2(0.14, 0.14), roughness: 0.72, metalness: 0.08 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xe6b68a, roughness: 0.54, metalness: 0.02 });
  const bootMat = new THREE.MeshStandardMaterial({ color: 0x111622, roughness: 0.42, metalness: 0.30 });

  torso.material = pbr.invisibleMat;
  const chest = new THREE.Mesh(geo.charChest, jacketMat); chest.position.set(0, 1.32, 0); chest.scale.set(1.12, 1.0, 0.72); chest.castShadow = true;
  const vest = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.50, 0.34), vestMat); vest.position.set(0, 1.32, 0.04);
  const pelvis = new THREE.Mesh(geo.charPelvis, pantsMat); pelvis.position.set(0, 0.94, 0); pelvis.scale.set(1.06, 1.0, 0.76);
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.21, 0.13, 10), vestMat); collar.position.set(0, 1.66, 0);
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.10, 0.18, 8), skinMat); neck.position.set(0, 1.72, 0);
  const shL = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), jacketMat); shL.position.set(-0.33, 1.54, 0);
  const shR = shL.clone(); shR.position.x = 0.33;
  const armL = new THREE.Mesh(geo.charArm, jacketMat); armL.position.set(-0.36, 1.24, 0.04); armL.rotation.x = -0.18;
  const armR = new THREE.Mesh(geo.charArm, jacketMat); armR.position.set(0.36, 1.28, 0.20); armR.rotation.x = -0.98;
  const trim = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.045, 0.05), new THREE.MeshBasicMaterial({ color: isPlayer ? 0x00f0ff : shirtHex })); trim.position.set(0, 1.46, 0.21);
  group.add(chest, vest, pelvis, collar, neck, shL, shR, armL, armR, trim);

  for (const leg of legs) {
    leg.material = pbr.invisibleMat;
    const sLeg = new THREE.Mesh(geo.charLimb, pantsMat); sLeg.position.set(0, -0.02, 0); sLeg.castShadow = true;
    const boot = new THREE.Mesh(geo.charBoot, bootMat); boot.position.set(0, -0.36, 0.06);
    const sole = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.04, 0.35), pbr.alloyMat); sole.position.set(0, -0.43, 0.06);
    leg.add(sLeg, boot, sole);
  }
  if (head) {
    head.material = pbr.invisibleMat;
    const sHead = new THREE.Mesh(geo.charHead, skinMat); sHead.position.set(0, 1.91, 0); sHead.castShadow = true;
    const hair = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.56), new THREE.MeshStandardMaterial({ color: isPlayer ? 0x0c1426 : 0x2a1f1a, roughness: 0.78 })); hair.position.set(0, 1.94, -0.02);
    const visor = new THREE.Mesh(geo.charVisor, new THREE.MeshBasicMaterial({ color: isPlayer ? 0x00f0ff : 0x162238, side: THREE.DoubleSide })); visor.position.set(0, 1.92, 0.01);
    group.add(sHead, hair, visor);
  }
  if (gun) {
    gun.material = pbr.invisibleMat;
    const rec = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.13, 0.42), pbr.darkSteelMat); rec.position.set(0.38, 1.30, 0.44);
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.36, 8), pbr.titaniumMat); bar.rotation.x = Math.PI * 0.5; bar.position.set(0.38, 1.33, 0.68);
    const opt = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.055, 0.11), pbr.drlEmitMat); opt.position.set(0.38, 1.38, 0.40);
    const mag = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.18, 0.08), pbr.carbonMat); mag.position.set(0.38, 1.18, 0.48);
    group.add(rec, bar, opt, mag);
  }
  return true;
}

function upgradeChopperGroup(group, pbr, geo) {
  if (group.userData.__pbrUpgraded) return false;
  let body = null, tail = null, rotor = null, beam = null;
  for (const ch of group.children) {
    if (!ch.isMesh || !ch.geometry || !ch.geometry.parameters) continue;
    const p = ch.geometry.parameters, t = ch.geometry.type;
    if (t === 'BoxGeometry' && Math.abs(p.width - 2.6) < 0.1 && Math.abs(p.depth - 5.6) < 0.1) body = ch;
    else if (t === 'BoxGeometry' && Math.abs(p.width - 0.6) < 0.05 && Math.abs(p.depth - 5.2) < 0.1) tail = ch;
    else if (t === 'BoxGeometry' && Math.abs(p.width - 11.0) < 0.2) rotor = ch;
    else if (t === 'ConeGeometry' && Math.abs(p.radius - 7.5) < 0.2) beam = ch;
  }
  if (!body || !rotor) return false;
  group.userData.__pbrUpgraded = true;
  body.visible = false; if (tail) tail.visible = false;
  const fuse = new THREE.Mesh(geo.heliBody, pbr.darkSteelMat); fuse.castShadow = true;
  const glass = new THREE.Mesh(geo.heliCanopy, pbr.glassTintMat);
  const boom = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.44, 5.2, 10), pbr.darkSteelMat); boom.rotation.x = Math.PI * 0.5; boom.position.set(0, 0.48, -4.6);
  const vFin = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.9, 1.1), pbr.darkSteelMat); vFin.position.set(0, 1.05, -6.95); vFin.rotation.x = -0.35;
  const hStab = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.10, 0.68), pbr.darkSteelMat); hStab.position.set(0, 0.48, -6.5);
  const tShroud = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.10, 8, 18), pbr.titaniumMat); tShroud.rotation.y = Math.PI * 0.5; tShroud.position.set(0, 0.55, -7.1);
  for (const sx of [-1.25, 1.25]) {
    const skid = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(sx,-1.25,-2.2), new THREE.Vector3(sx,-1.25,2.0), new THREE.Vector3(sx,-0.95,2.5)]), 10, 0.08, 6, false), pbr.titaniumMat);
    const stF = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.0, 6), pbr.titaniumMat); stF.position.set(sx * 0.85, -0.88, 1.0); stF.rotation.z = sx > 0 ? 0.36 : -0.36;
    const stR = stF.clone(); stR.position.z = -1.2; group.add(skid, stF, stR);
  }
  const navL = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff1133 })); navL.position.set(-1.35, -0.2, 0.4);
  const navR = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6), new THREE.MeshBasicMaterial({ color: 0x00ff88 })); navR.position.set(1.35, -0.2, 0.4);
  group.add(fuse, glass, boom, vFin, hStab, tShroud, navL, navR);
  rotor.material = pbr.invisibleMat; rotor.add(new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.38, 0.34, 12), pbr.titaniumMat));
  for (let i = 0; i < 4; i++) { const bl = new THREE.Mesh(new THREE.BoxGeometry(11.6, 0.05, 0.34), i % 2 === 0 ? pbr.carbonMat : pbr.darkAlloyMat); bl.rotation.y = (i * Math.PI) * 0.5; rotor.add(bl); }
  if (beam) beam.material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.FrontSide,
    vertexShader: `varying vec2 vUv; varying vec3 vN; varying vec3 vV; void main(){ vUv=uv; vN=normalize(normalMatrix*normal); vec4 mv=modelViewMatrix*vec4(position,1.0); vV=normalize(-mv.xyz); gl_Position=projectionMatrix*mv; }`,
    fragmentShader: `varying vec2 vUv; varying vec3 vN; varying vec3 vV; void main(){ float v=smoothstep(0.05,0.88,vUv.y)*smoothstep(1.0,0.92,vUv.y); float e=pow(abs(dot(normalize(vN),normalize(vV))),2.2); gl_FragColor=vec4(0.84,0.93,1.0,v*e*0.18); }`,
  });
  return true;
}


window.CyberTheftPBR = {
  hash2, smoothNoise, fbm, setSRGB, heightToNormal,
  createLoftedBody, createExtrudedProfile,
  createPBRTextures, buildGeometryCache,
  upgradeVehicleGroup, upgradeCharacterGroup, upgradeChopperGroup,
};
})();
