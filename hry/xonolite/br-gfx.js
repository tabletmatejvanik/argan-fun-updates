// Xonolite Royale br2 — High-Res Procedural PBR (Albedo+Normal+Roughness+Metalness+AO), Rayleigh/Mie Sky, Dual GPU Particles & SSR RT-Hybrid + Contact AO
(function () {
  'use strict';

  const LUT_PRESETS = [
    { id: 'day',   label: 'DAYLIGHT', lift: [0.004, 0.006, 0.010], gamma: [1.03, 1.02, 1.00], gain: [1.06, 1.04, 1.01], sat: 1.18, contrast: 1.07, zenith: [0.08, 0.31, 0.78], horizon: [0.58, 0.79, 0.96], sun: [1.00, 0.94, 0.80], fog: 0x88bde8 },
    { id: 'gold',  label: 'GOLDEN',   lift: [0.012, 0.006, 0.002], gamma: [1.06, 1.01, 0.94], gain: [1.14, 1.01, 0.87], sat: 1.22, contrast: 1.10, zenith: [0.12, 0.22, 0.56], horizon: [0.96, 0.54, 0.32], sun: [1.00, 0.70, 0.36], fog: 0xcf845e },
    { id: 'storm', label: 'STORM',    lift: [0.012, 0.004, 0.024], gamma: [1.00, 0.94, 1.08], gain: [1.05, 0.93, 1.19], sat: 1.14, contrast: 1.12, zenith: [0.08, 0.05, 0.22], horizon: [0.42, 0.16, 0.54], sun: [0.85, 0.58, 1.00], fog: 0x4b2a6e },
    { id: 'cyber', label: 'CYBER',    lift: [0.000, 0.008, 0.020], gamma: [1.02, 1.03, 1.07], gain: [1.06, 1.05, 1.14], sat: 1.24, contrast: 1.10, zenith: [0.02, 0.05, 0.18], horizon: [0.14, 0.26, 0.48], sun: [0.55, 0.92, 1.00], fog: 0x182646 }
  ];

  function detectGPU(gl) {
    let raw = 'WebGL';
    try {
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      raw = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || raw) : String(gl.getParameter(gl.RENDERER) || raw);
    } catch (_) {}
    const low = raw.toLowerCase();
    const isSW = /swiftshader|llvmpipe|software|mesa offscreen|basic render driver/.test(low);
    const isNvidia = /nvidia|geforce|rtx|gtx|quadro/.test(low);
    const isArc = /intel.*arc|arc\(tm\)|arc a\d|arc b\d|xe\s*graphics|alchemist|battlemage/.test(low);
    const isAdreno = /adreno/.test(low);
    const isAmd = /amd|radeon|rx\s*\d/.test(low);
    const isApple = /apple\s*m\d|apple\s*gpu|apple\s*a1[4-9]/.test(low);
    let ag = 0; const am = low.match(/adreno[^\d]*(\d{3,4})/); if (am) ag = parseInt(am[1], 10) || 0;
    let shortName = 'WebGL', rtCapable = false, tier = 'medium';
    if (isSW) { shortName = 'SW'; rtCapable = false; tier = 'low'; }
    else if (isNvidia) { const m = raw.match(/(RTX\s*\d{3,4}\s*(?:Ti|SUPER)?|GTX\s*\d{3,4}\s*(?:Ti)?)/i); shortName = m ? m[1].replace(/\s+/g, ' ').toUpperCase() : 'NVIDIA'; rtCapable = true; tier = /rtx/i.test(low) ? 'ultra' : 'high'; }
    else if (isArc) { const m = raw.match(/(Arc\s*[AB]?\d{3,4}\w?)/i); shortName = m ? 'Intel ' + m[1] : 'Intel Arc'; rtCapable = true; tier = /arc/i.test(low) ? 'ultra' : 'high'; }
    else if (isAdreno) { shortName = ag ? `Adreno ${ag}` : 'Adreno'; rtCapable = ag === 0 || ag >= 640; tier = ag >= 730 ? 'ultra' : (ag >= 640 ? 'high' : 'medium'); }
    else if (isAmd) { const m = raw.match(/(RX\s*\d{4}\s*(?:XT|XTX)?)/i); shortName = m ? 'AMD ' + m[1] : 'AMD Radeon'; rtCapable = true; tier = /rx\s*[6789]\d{3}/i.test(low) ? 'ultra' : 'high'; }
    else if (isApple) { const m = raw.match(/(Apple\s*M\d\w*|Apple\s*GPU)/i); shortName = m ? m[1] : 'Apple GPU'; rtCapable = true; tier = /m[234]/i.test(low) ? 'ultra' : 'high'; }
    else { shortName = raw.replace(/ANGLE\s*\(|\)/gi, '').slice(0, 16).trim() || 'GPU'; }
    const hasWebGPU = Boolean(typeof navigator !== 'undefined' && navigator.gpu);
    let maxAniso = 1;
    try { const e = gl.getExtension('EXT_texture_filter_anisotropic'); if (e) maxAniso = Math.min(16, gl.getParameter(e.MAX_TEXTURE_MAX_ANISOTROPY_EXT) || 4); } catch (_) {}
    return { raw, shortName, rtCapable, tier, hasWebGPU, isSW, maxAniso, rtSteps: tier === 'ultra' ? 16 : (tier === 'high' ? 12 : 8) };
  }

  function hash2(x, y) { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123; return s - Math.floor(s); }
  function noise2(x, y) {
    const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
    const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
    const a = hash2(ix, iy), b = hash2(ix + 1, iy), c = hash2(ix, iy + 1), d = hash2(ix + 1, iy + 1);
    return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
  }
  function tileNoise(u, v, freq) {
    const x = u * freq, y = v * freq;
    const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
    const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
    const x0 = ix % freq, x1 = (ix + 1) % freq, y0 = iy % freq, y1 = (iy + 1) % freq;
    const a = hash2(x0, y0), b = hash2(x1, y0), c = hash2(x0, y1), d = hash2(x1, y1);
    return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
  }
  function tileFbm(u, v, baseFreq, oct = 4) {
    let val = 0, amp = 0.5, f = baseFreq, sum = 0;
    for (let i = 0; i < oct; i++) { val += amp * tileNoise(u, v, f); sum += amp; f *= 2; amp *= 0.5; }
    return val / sum;
  }
  function fbm(x, y, oct = 4) {
    let v = 0, a = 0.5, f = 1;
    for (let i = 0; i < oct; i++) { v += a * noise2(x * f, y * f); f *= 2.02; a *= 0.5; }
    return v;
  }
  function setSRGB(t) {
    if (THREE.SRGBColorSpace) t.colorSpace = THREE.SRGBColorSpace;
    else if (THREE.sRGBEncoding) t.encoding = THREE.sRGBEncoding;
    return t;
  }

  // Sobel 3x3 tangent-space Normal Map + Horizon-based AO map from Heightfield!
  function buildNormalAndAO(hData, S, strength) {
    const nCan = document.createElement('canvas'), aCan = document.createElement('canvas');
    nCan.width = nCan.height = aCan.width = aCan.height = S;
    const nImg = nCan.getContext('2d').createImageData(S, S), nd = nImg.data;
    const aImg = aCan.getContext('2d').createImageData(S, S), ad = aImg.data;
    for (let y = 0; y < S; y++) {
      const ym = (y - 1 + S) % S, yp = (y + 1) % S;
      for (let x = 0; x < S; x++) {
        const xm = (x - 1 + S) % S, xp = (x + 1) % S;
        const tl = hData[ym * S + xm], t = hData[ym * S + x], tr = hData[ym * S + xp];
        const l = hData[y * S + xm], c = hData[y * S + x], r = hData[y * S + xp];
        const bl = hData[yp * S + xm], b = hData[yp * S + x], br = hData[yp * S + xp];
        const dx = ((tr + 2 * r + br) - (tl + 2 * l + bl)) * 0.25 * strength;
        const dy = ((bl + 2 * b + br) - (tl + 2 * t + tr)) * 0.25 * strength;
        const len = Math.hypot(dx, dy, 1), i = (y * S + x) * 4;
        nd[i] = Math.round(((-dx / len) * 0.5 + 0.5) * 255);
        nd[i + 1] = Math.round(((-dy / len) * 0.5 + 0.5) * 255);
        nd[i + 2] = Math.round(((1 / len) * 0.5 + 0.5) * 255);
        nd[i + 3] = 255;
        // Crevice ambient occlusion: concave spots darken
        const avg = (tl + t + tr + l + r + bl + b + br) * 0.125;
        const occ = Math.max(0.32, Math.min(1.0, 0.86 + (c - avg) * 2.2));
        const av = Math.round(occ * 255);
        ad[i] = ad[i + 1] = ad[i + 2] = av; ad[i + 3] = 255;
      }
    }
    nCan.getContext('2d').putImageData(nImg, 0, 0);
    aCan.getContext('2d').putImageData(aImg, 0, 0);
    return { normalMap: new THREE.CanvasTexture(nCan), aoMap: new THREE.CanvasTexture(aCan) };
  }

  function makePBRSet(S, aniso, repX, repY, strength, painter, withMetal = false) {
    const cCan = document.createElement('canvas'), rCan = document.createElement('canvas');
    const mCan = withMetal ? document.createElement('canvas') : null;
    cCan.width = cCan.height = rCan.width = rCan.height = S;
    if (mCan) mCan.width = mCan.height = S;
    const cImg = cCan.getContext('2d').createImageData(S, S);
    const rImg = rCan.getContext('2d').createImageData(S, S);
    const mImg = mCan ? mCan.getContext('2d').createImageData(S, S) : null;
    const hData = new Float32Array(S * S);
    const clamp8 = v => v < 0 ? 0 : (v > 255 ? 255 : Math.round(v));
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const idx = y * S + x, p = idx * 4;
      const out = painter(x / S, y / S, x, y);
      cImg.data[p] = clamp8(out[0]); cImg.data[p + 1] = clamp8(out[1]); cImg.data[p + 2] = clamp8(out[2]); cImg.data[p + 3] = 255;
      const rv = clamp8(out[3] * 255);
      rImg.data[p] = rImg.data[p + 1] = rImg.data[p + 2] = rv; rImg.data[p + 3] = 255;
      hData[idx] = out[4];
      if (mImg) {
        const mv = clamp8((out[5] !== undefined ? out[5] : 0) * 255);
        mImg.data[p] = mImg.data[p + 1] = mImg.data[p + 2] = mv; mImg.data[p + 3] = 255;
      }
    }
    cCan.getContext('2d').putImageData(cImg, 0, 0);
    rCan.getContext('2d').putImageData(rImg, 0, 0);
    const map = setSRGB(new THREE.CanvasTexture(cCan));
    const roughnessMap = new THREE.CanvasTexture(rCan);
    const { normalMap, aoMap } = buildNormalAndAO(hData, S, strength);
    aoMap.channel = 0; // Three.js r151+: read UV channel 0 so AO works on every built-in geometry without cloning uv1!
    const metalnessMap = mCan ? (mCan.getContext('2d').putImageData(mImg, 0, 0), new THREE.CanvasTexture(mCan)) : null;
    [map, roughnessMap, normalMap, aoMap, metalnessMap].forEach(t => {
      if (!t) return;
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(repX, repY);
      t.anisotropy = aniso;
    });
    return { map, roughnessMap, normalMap, aoMap, metalnessMap };
  }

  function createPBRLibrary(aniso) {
    // 1. Terrain micro-detail (256px seamless grass blades + pebbles + soil grit!)
    const terrainTex = makePBRSet(256, aniso, 46, 46, 4.2, (u, v) => {
      const n = tileFbm(u, v, 8, 4), g = tileFbm(u, v, 32, 2);
      const peb = Math.pow(tileNoise(u, v, 64), 3.0);
      const blade = Math.sin((u * 38 + n * 4) * Math.PI * 2) * 0.5 + 0.5;
      const shade = 205 + (n - 0.5) * 48 + (g - 0.5) * 32 + (blade - 0.5) * 18 - peb * 28;
      return [shade, shade + 2, shade - 4, 0.72 + (1 - n) * 0.22 - peb * 0.12, n * 0.45 + g * 0.35 + peb * 0.30];
    });
    // 2. Wood planks (256px natural cedar grain, bevelled seams, knots & round nail heads!)
    const wood = makePBRSet(256, aniso, 2, 2, 3.4, (u, v) => {
      const pIdx = Math.floor(v * 5), sv = (v * 5) % 1;
      const hOff = hash2(pIdx, 7.3);
      const su = (u * 2 + hOff) % 1;
      const seamV = Math.min(sv, 1 - sv), seamU = Math.min(su, 1 - su);
      const bevel = Math.min(1, seamV / 0.045) * Math.min(1, seamU / 0.016);
      const groove = seamV < 0.016 || seamU < 0.007 ? 0.34 : (0.78 + 0.22 * bevel);
      const wave = tileFbm(u, v, 4, 3) * 0.08;
      const fiber = tileFbm(u + hOff, v + wave, 8, 3);
      const rings = Math.sin((v * 18 + fiber * 2.1 + pIdx * 1.9) * Math.PI * 2) * 0.5 + 0.5;
      const knotD = Math.hypot((u - (0.2 + hash2(pIdx, 2.1) * 0.6)) * 2.2, (sv - 0.5) * 1.4);
      const knot = Math.max(0, 1 - knotD * 6.5);
      const nail = (Math.hypot(su - 0.045, sv - 0.22) < 0.013 || Math.hypot(su - 0.045, sv - 0.78) < 0.013 || Math.hypot(su - 0.955, sv - 0.22) < 0.013) ? 1 : 0;
      const base = (0.82 + (hash2(pIdx, 1.4) - 0.5) * 0.16 + (rings - 0.5) * 0.10 + (fiber - 0.5) * 0.12 - knot * 0.20) * groove;
      if (nail) return [92, 96, 102, 0.34, 0.85, 0.9];
      return [176 * base, 128 * base, 80 * base, 0.60 + (1 - rings) * 0.16 + (1 - groove) * 0.18, (0.64 + rings * 0.12 - knot * 0.14) * bevel, 0.0];
    }, true);
    // 3. Masonry brick (256px deep recessed mortar + weathered clay variation!)
    const brick = makePBRSet(256, aniso, 2, 2, 6.0, (u, v) => {
      const row = Math.floor(v * 8), off = (row % 2) * 0.5;
      const bu = (u * 4 + off) % 1, bv = (v * 8) % 1;
      const edgeU = Math.min(bu, 1 - bu), edgeV = Math.min(bv, 1 - bv);
      const grit = tileFbm(u, v, 32, 3);
      const m = edgeU < 0.042 || edgeV < 0.08;
      if (m) return [138 + grit * 26, 132 + grit * 24, 125 + grit * 22, 0.96, 0.10 + grit * 0.12];
      const bevel = Math.min(1, (edgeU - 0.042) / 0.06) * Math.min(1, (edgeV - 0.08) / 0.09);
      const bId = hash2(Math.floor(u * 4 + off), row);
      const moss = v > 0.72 ? Math.max(0, (tileFbm(u, v, 16, 2) - 0.45) * 1.4) : 0;
      const r = (146 + bId * 44 + (grit - 0.5) * 32) * (1 - moss * 0.45) + 58 * moss * 0.45;
      const g = (76 + bId * 26 + (grit - 0.5) * 24) * (1 - moss * 0.35) + 92 * moss * 0.35;
      const b = (62 + bId * 18 + (grit - 0.5) * 18) * (1 - moss * 0.45) + 46 * moss * 0.45;
      return [r, g, b, 0.72 + (1 - bevel) * 0.20 + (grit - 0.5) * 0.12, 0.60 + bevel * 0.32 + grit * 0.14];
    });
    // 4. Riveted brushed industrial steel (256px metalnessMap + wear scratches!)
    const metal = makePBRSet(256, aniso, 2, 2, 4.8, (u, v, x, y) => {
      const rib = Math.sin(u * Math.PI * 16) * 0.5 + 0.5;
      const pEdge = Math.min(u, 1 - u, v, 1 - v);
      const seam = pEdge < 0.022 ? 0.42 : 1.0;
      const brush = tileFbm(u, v, 64, 2);
      const rust = Math.max(0, (tileFbm(u, v, 8, 3) - 0.66) * 2.5) * (1 - rib * 0.5);
      const rivet = (Math.hypot((v * 8) % 1 - 0.5, (pEdge - 0.048) * 15.0) < 0.16);
      const wear = rib > 0.78 ? 0.16 : 0.0;
      const c = (118 + rib * 44 + (brush - 0.5) * 26 + (rivet ? 28 : 0)) * seam;
      const r = c * (1 - rust) + 128 * rust, g = (c + 8) * (1 - rust) + 74 * rust, b = (c + 18) * (1 - rust) + 48 * rust;
      return [r, g, b, 0.24 + (1 - rib) * 0.22 + rust * 0.58 - wear * 0.12, (rivet ? 0.98 : rib * 0.72) * seam, Math.max(0.15, 0.90 - rust * 0.72)];
    }, true);
    // 5. Roof shingles (256px overlapping slate terracotta tiles!)
    const roof = makePBRSet(256, aniso, 3, 3, 5.2, (u, v) => {
      const r = Math.floor(v * 8), off = (r % 2) * 0.5;
      const bx = (u * 6 + off) % 1, by = (v * 8) % 1;
      const n = tileFbm(u, v, 16, 3);
      const gap = bx < 0.045 || by < 0.10 ? 0.48 : 1.0;
      const t = (0.78 + hash2(Math.floor(u * 6 + off), r) * 0.30 + (n - 0.5) * 0.18) * gap;
      return [142 * t, 58 * t, 48 * t, 0.72 + (1 - gap) * 0.22 + (n - 0.5) * 0.10, (0.35 + by * 0.60) * gap];
    });
    // 6. Granite Rock / Boulders (256px fractured quartz strata!)
    const rock = makePBRSet(256, aniso, 2, 2, 6.2, (u, v) => {
      const n = tileFbm(u, v, 8, 4), cr = Math.abs(tileFbm(u, v, 16, 3) * 2 - 1);
      const crack = cr < 0.09 ? 0.55 : 1.0;
      const c = (102 + n * 86) * crack;
      return [c, c + 4, c + 12, 0.70 + (1 - n) * 0.24, n * crack * 0.95];
    });
    // 7. Architectural Concrete / Plaster (city towers & houses!)
    const plaster = makePBRSet(256, aniso, 2, 2, 3.6, (u, v) => {
      const pEdge = Math.min((u * 4) % 1, 1 - (u * 4) % 1, (v * 4) % 1, 1 - (v * 4) % 1);
      const seam = pEdge < 0.025 ? 0.76 : 1.0;
      const n = tileFbm(u, v, 16, 3);
      const v0 = (204 + (n - 0.5) * 34) * seam;
      return [v0, v0 - 4, v0 - 12, 0.78 + (1 - n) * 0.16, (0.55 + n * 0.30) * seam];
    });
    // 8. Asphalt City Road (256px aggregate gravel + subtle sheen!)
    const asphalt = makePBRSet(256, aniso, 6, 6, 4.5, (u, v) => {
      const g = tileFbm(u, v, 32, 3), sp = tileNoise(u, v, 64);
      const damp = tileFbm(u, v, 4, 2);
      const c = 44 + g * 26 + sp * 14;
      const puddle = damp > 0.60 ? (damp - 0.60) * 1.9 : 0;
      return [c, c + 2, c + 6, Math.max(0.14, 0.78 - puddle * 0.60), g * 0.5 + sp * 0.4];
    });
    // 9. Furrowed Tree Bark (128px)
    const bark = makePBRSet(128, aniso, 2, 2, 5.5, (u, v) => {
      const f = tileFbm(u, v, 8, 3);
      const ridge = Math.sin((u * 14 + f * 2.2) * Math.PI * 2) * 0.5 + 0.5;
      const t = 0.55 + ridge * 0.55 + (f - 0.5) * 0.25;
      return [88 * t, 56 * t, 36 * t, 0.90, ridge * 0.8 + f * 0.2];
    });
    // 10. Layered Pine Foliage Needles (128px)
    const foliage = makePBRSet(128, aniso, 2, 2, 4.4, (u, v) => {
      const n = tileFbm(u, v, 16, 3), nd = tileNoise(u, v, 32);
      const t = 0.68 + n * 0.42 + nd * 0.16;
      return [38 * t, 128 * t, 52 * t, 0.68 + (1 - nd) * 0.22, n * 0.6 + nd * 0.4];
    });
    // 11. Skyscraper Glass Window Curtain Wall (256px glowing offices + metallic mullions!)
    const glassWall = makePBRSet(256, aniso, 2, 4, 4.0, (u, v) => {
      const gx = (u * 4) % 1, gy = (v * 6) % 1;
      const mul = gx < 0.08 || gx > 0.92 || gy < 0.12 || gy > 0.88;
      if (mul) return [42, 50, 64, 0.34, 0.92, 0.86];
      const cell = hash2(Math.floor(u * 4), Math.floor(v * 6));
      const lit = cell > 0.64;
      const tint = cell * 18;
      return lit ? [232, 214, 168, 0.08, 0.22, 0.55] : [38 + tint, 78 + tint * 1.4, 122 + tint * 1.8, 0.06, 0.22, 0.78];
    }, true);

    return { terrainTex, wood, brick, metal, roof, rock, plaster, asphalt, bark, foliage, glassWall };
  }

  function buildSkyEnvMap(renderer, preset) {
    const pmrem = new THREE.PMREMGenerator(renderer);
    const s = new THREE.Scene();
    s.background = new THREE.Color().setRGB(...preset.horizon);
    const top = new THREE.Mesh(new THREE.BoxGeometry(48, 1, 48), new THREE.MeshBasicMaterial({ color: new THREE.Color(...preset.zenith).multiplyScalar(1.4) }));
    top.position.y = 16; s.add(top);
    const bot = new THREE.Mesh(new THREE.BoxGeometry(48, 1, 48), new THREE.MeshBasicMaterial({ color: 0x3b4e38 }));
    bot.position.y = -12; s.add(bot);
    const sun = new THREE.Mesh(new THREE.SphereGeometry(5, 14, 10), new THREE.MeshBasicMaterial({ color: new THREE.Color(...preset.sun).multiplyScalar(3.0) }));
    sun.position.set(18, 13, -18); s.add(sun);
    const cityGlow = new THREE.Mesh(new THREE.BoxGeometry(14, 4, 2), new THREE.MeshBasicMaterial({ color: 0x38bdf8 }));
    cityGlow.position.set(0, -1, 20); s.add(cityGlow);
    const rt = pmrem.fromScene(s, 0.035);
    pmrem.dispose();
    return rt.texture;
  }

  function createSkyDome(radius = 520) {
    const uniforms = {
      uTime: { value: 0 },
      uSunDir: { value: new THREE.Vector3(0.55, 0.42, -0.72).normalize() },
      uZenith: { value: new THREE.Color(...LUT_PRESETS[0].zenith) },
      uHorizon: { value: new THREE.Color(...LUT_PRESETS[0].horizon) },
      uSunColor: { value: new THREE.Color(...LUT_PRESETS[0].sun) }
    };
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 36, 22), new THREE.ShaderMaterial({
      uniforms, side: THREE.BackSide, depthWrite: false, fog: false,
      vertexShader: `varying vec3 vDir; void main(){ vDir=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
      fragmentShader: `varying vec3 vDir; uniform float uTime; uniform vec3 uSunDir; uniform vec3 uZenith; uniform vec3 uHorizon; uniform vec3 uSunColor;
        float hash(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453123); }
        float noise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }
        float fbm(vec2 p){ float v=0.0,a=0.5; for(int i=0;i<5;i++){ v+=a*noise(p); p*=2.05; a*=0.5; } return v; }
        void main(){
          vec3 d = normalize(vDir);
          float h = max(0.0, d.y);
          vec3 sky = mix(uHorizon, uZenith, pow(h, 0.52));
          float mu = max(0.0, dot(d, normalize(uSunDir)));
          float g = 0.80;
          sky += uSunColor * min(2.8, (1.0 - g*g) / pow(max(0.12, 1.0 + g*g - 2.0*g*mu), 1.5)) * 0.16;
          sky += uSunColor * smoothstep(0.9968, 0.9986, mu) * 2.5;
          if (d.y > 0.025) {
            vec2 cp = d.xz / (d.y + 0.22) * 1.15 + vec2(uTime * 0.011, uTime * 0.004);
            float cl = fbm(cp * 1.7);
            float cm = smoothstep(0.45, 0.78, cl) * smoothstep(0.025, 0.18, d.y) * smoothstep(0.98, 0.32, d.y);
            float rim = smoothstep(0.42, 0.62, cl) - smoothstep(0.62, 0.82, cl);
            vec3 cCol = mix(uHorizon * 1.15, vec3(1.06) + uSunColor * 0.28, 0.42 + mu * 0.48 + rim * 0.25);
            sky = mix(sky, cCol, cm * 0.68);
          }
          if (d.y < 0.0) sky = mix(uHorizon, uZenith * 0.35, min(1.0, -d.y * 3.0));
          gl_FragColor = vec4(sky, 1.0);
        }`
    }));
    mesh.frustumCulled = false;
    return { mesh, uniforms };
  }

  function createOceanPlane(size = 820) {
    const uniforms = {
      uTime: { value: 0 },
      uSunDir: { value: new THREE.Vector3(0.55, 0.42, -0.72).normalize() },
      uShallow: { value: new THREE.Color(0x16b8cf) },
      uDeep: { value: new THREE.Color(0x074372) },
      uSunColor: { value: new THREE.Color(1.0, 0.95, 0.82) }
    };
    const geo = new THREE.PlaneGeometry(size, size, 64, 64);
    geo.rotateX(-Math.PI * 0.5);
    const mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({
      uniforms, transparent: true,
      vertexShader: `uniform float uTime; varying vec3 vWPos;
        void main(){
          vec3 p = position;
          p.y += sin(p.x * 0.08 + uTime * 1.45) * 0.22 + cos(p.z * 0.07 + uTime * 1.15) * 0.18;
          vec4 wp = modelMatrix * vec4(p, 1.0); vWPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }`,
      fragmentShader: `uniform float uTime; uniform vec3 uSunDir; uniform vec3 uShallow; uniform vec3 uDeep; uniform vec3 uSunColor;
        varying vec3 vWPos;
        void main(){
          float r = length(vWPos.xz);
          float w1 = sin(vWPos.x * 0.26 + uTime * 2.2 + cos(vWPos.z * 0.19) * 1.3);
          float w2 = cos(vWPos.z * 0.31 - uTime * 1.8 + sin(vWPos.x * 0.16) * 1.1);
          float w3 = sin((vWPos.x + vWPos.z) * 0.42 + uTime * 2.7);
          vec3 n = normalize(vec3((w1 + w2 + w3 * 0.4) * 0.085, 1.0, (w2 - w1 + w3 * 0.4) * 0.085));
          vec3 v = normalize(cameraPosition - vWPos);
          float fres = pow(1.0 - max(0.0, dot(n, v)), 3.0);
          vec3 base = mix(uShallow, uDeep, smoothstep(72.0, 185.0, r));
          vec3 skyRefl = mix(uShallow * 1.3, vec3(0.70, 0.88, 1.0), 0.58);
          vec3 h = normalize(normalize(uSunDir) + v);
          float spec = pow(max(0.0, dot(n, h)), 112.0) * 2.2;
          float foam = smoothstep(106.0, 128.0, r) * (1.0 - smoothstep(128.0, 142.0, r)) * (0.45 + 0.55 * sin(r * 0.65 - uTime * 2.6)) * 0.42;
          vec3 col = mix(base, skyRefl, fres * 0.76) + uSunColor * spec + vec3(0.92, 0.98, 1.0) * foam;
          gl_FragColor = vec4(col, 0.91);
        }`
    }));
    mesh.position.y = 0.0;
    return { mesh, uniforms };
  }

  // Persistent Ambient GPU Particle Field (1,200 sunlit dust motes / pollen / glowing city embers drifting around camera!)
  function createAmbientParticles(count = 1200) {
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(count * 3), seed = new Float32Array(count * 3), col = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      pos[i*3] = (Math.random() - 0.5) * 90;
      pos[i*3+1] = Math.random() * 24;
      pos[i*3+2] = (Math.random() - 0.5) * 90;
      seed[i*3] = Math.random() * 6.283; seed[i*3+1] = 0.6 + Math.random() * 1.4; seed[i*3+2] = 0.5 + Math.random() * 1.2;
      const golden = Math.random() < 0.65;
      col[i*3] = golden ? 1.0 : 0.45; col[i*3+1] = golden ? 0.93 : 0.85; col[i*3+2] = golden ? 0.65 : 1.0;
    }
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 3));
    geo.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
    const uniforms = { uTime: { value: 0 }, uCenter: { value: new THREE.Vector3() }, uPixelRatio: { value: 1 } };
    const points = new THREE.Points(geo, new THREE.ShaderMaterial({
      uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `attribute vec3 aSeed; attribute vec3 aColor; uniform float uTime; uniform vec3 uCenter; uniform float uPixelRatio;
        varying vec3 vColor; varying float vAlpha;
        void main(){
          vec3 p = position;
          p.x += sin(uTime * 0.45 * aSeed.y + aSeed.x) * 3.8 + uTime * 0.6;
          p.y += cos(uTime * 0.35 * aSeed.y + aSeed.x * 1.7) * 1.4;
          p.z += cos(uTime * 0.40 * aSeed.y + aSeed.x * 2.1) * 3.8;
          vec3 rel = mod(p - uCenter + vec3(45.0, 12.0, 45.0), vec3(90.0, 24.0, 90.0)) - vec3(45.0, 12.0, 45.0);
          vec3 wp = uCenter + rel;
          vec4 mv = modelViewMatrix * vec4(wp, 1.0);
          float dist = length(rel);
          gl_PointSize = clamp((18.0 * aSeed.z * uPixelRatio) / max(1.2, -mv.z), 1.4, 9.0);
          vAlpha = smoothstep(44.0, 14.0, dist) * (0.28 + 0.32 * sin(uTime * 2.0 * aSeed.y + aSeed.x));
          vColor = aColor;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `varying vec3 vColor; varying float vAlpha; void main(){ float d=length(gl_PointCoord-0.5); if(d>0.5) discard; gl_FragColor=vec4(vColor, pow(1.0-d*2.0,1.8)*vAlpha); }`
    }));
    points.frustumCulled = false;
    return { points, uniforms };
  }

  // Combat & Harvest GPU Burst Particle Pool (1,400 particles)
  function createGPUParticlePool(maxCount = 1400) {
    const geo = new THREE.BufferGeometry();
    const o = new Float32Array(maxCount * 3), v = new Float32Array(maxCount * 3), c = new Float32Array(maxCount * 3);
    const b = new Float32Array(maxCount).fill(-100), l = new Float32Array(maxCount).fill(0.5), sz = new Float32Array(maxCount).fill(26);
    const aO = new THREE.BufferAttribute(o, 3), aV = new THREE.BufferAttribute(v, 3), aC = new THREE.BufferAttribute(c, 3);
    const aB = new THREE.BufferAttribute(b, 1), aL = new THREE.BufferAttribute(l, 1), aS = new THREE.BufferAttribute(sz, 1);
    geo.setAttribute('position', aO); geo.setAttribute('aVel', aV); geo.setAttribute('aColor', aC);
    geo.setAttribute('aBirth', aB); geo.setAttribute('aLife', aL); geo.setAttribute('aSize', aS);
    const uniforms = { uTime: { value: 0 }, uPixelRatio: { value: 1 } };
    const points = new THREE.Points(geo, new THREE.ShaderMaterial({
      uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `attribute vec3 aVel; attribute vec3 aColor; attribute float aBirth; attribute float aLife; attribute float aSize;
        varying vec3 vColor; varying float vAlpha; uniform float uTime; uniform float uPixelRatio;
        void main(){
          float age = uTime - aBirth;
          if (age < 0.0 || age > aLife) { gl_Position=vec4(2,2,2,1); gl_PointSize=0.0; vAlpha=0.0; vColor=aColor; return; }
          float t = age / aLife;
          vec3 p = position + aVel * age + vec3(0.0, -5.2 * age * age, 0.0);
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_PointSize = clamp((aSize * (1.0 - t * 0.45) * uPixelRatio) / max(0.8, -mv.z), 1.6, 38.0);
          vColor = aColor * (1.6 - t * 0.4); vAlpha = (1.0 - t) * (1.0 - t);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `varying vec3 vColor; varying float vAlpha; void main(){ float d=length(gl_PointCoord-0.5); if(d>0.5) discard; gl_FragColor=vec4(vColor,pow(1.0-d*2.0,1.5)*vAlpha); }`
    }));
    points.frustumCulled = false;
    let cur = 0;
    return {
      points, uniforms,
      burst(x, y, z, hex, count = 18, spd = 9, life = 0.62, size = 28) {
        const col = new THREE.Color(hex), now = uniforms.uTime.value;
        for (let i = 0; i < count; i++) {
          const idx = cur; cur = (cur + 1) % maxCount;
          o[idx*3] = x + (Math.random()-0.5)*0.32; o[idx*3+1] = y + (Math.random()-0.5)*0.32; o[idx*3+2] = z + (Math.random()-0.5)*0.32;
          v[idx*3] = (Math.random()-0.5)*spd; v[idx*3+1] = 2.2 + Math.random()*spd*0.7; v[idx*3+2] = (Math.random()-0.5)*spd;
          c[idx*3] = col.r; c[idx*3+1] = col.g; c[idx*3+2] = col.b;
          b[idx] = now; l[idx] = life * (0.6 + Math.random()*0.7); sz[idx] = size * (0.7 + Math.random()*0.6);
        }
        aO.needsUpdate = aV.needsUpdate = aC.needsUpdate = aB.needsUpdate = aL.needsUpdate = aS.needsUpdate = true;
      }
    };
  }

  // SSR Ray-Marched Reflections (ocean + wet asphalt + metallic steel!) + Screen-Space Contact AO + Bloom + Motion Blur + ACES 3-way LUT
  function createPostPipeline(renderer, width, height, gpuInfo) {
    const mk = (w, h) => new THREE.WebGLRenderTarget(Math.max(16, Math.round(w)), Math.max(16, Math.round(h)), {
      minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, format: THREE.RGBAFormat, depthBuffer: true, stencilBuffer: false
    });
    let sceneRT = mk(width, height), bRT1 = mk(width * 0.35, height * 0.35), bRT2 = mk(width * 0.35, height * 0.35);
    const quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), quadGeo = new THREE.PlaneGeometry(2, 2);

    const brightScene = new THREE.Scene(), brightMat = new THREE.ShaderMaterial({
      uniforms: { tScene: { value: sceneRT.texture }, uThreshold: { value: 0.72 } },
      vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0,1); }`,
      fragmentShader: `varying vec2 vUv; uniform sampler2D tScene; uniform float uThreshold; void main(){ vec3 c=texture2D(tScene,vUv).rgb; float l=max(c.r,max(c.g,c.b))*0.7+dot(c,vec3(0.2126,0.7152,0.0722))*0.3; float s=clamp((l-uThreshold)/0.26,0.0,1.0); gl_FragColor=vec4(c*s*s,1.0); }`,
      depthTest: false, depthWrite: false
    });
    brightScene.add(new THREE.Mesh(quadGeo, brightMat));

    const blurScene = new THREE.Scene(), blurMat = new THREE.ShaderMaterial({
      uniforms: { tInput: { value: bRT1.texture }, uDir: { value: new THREE.Vector2(1 / Math.max(1, bRT1.width), 0) } },
      vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0,1); }`,
      fragmentShader: `varying vec2 vUv; uniform sampler2D tInput; uniform vec2 uDir; void main(){ vec3 s=texture2D(tInput,vUv).rgb*0.227027+texture2D(tInput,vUv+uDir*1.384615).rgb*0.316216+texture2D(tInput,vUv-uDir*1.384615).rgb*0.316216+texture2D(tInput,vUv+uDir*3.230769).rgb*0.070270+texture2D(tInput,vUv-uDir*3.230769).rgb*0.070270; gl_FragColor=vec4(s,1.0); }`,
      depthTest: false, depthWrite: false
    });
    blurScene.add(new THREE.Mesh(quadGeo, blurMat));

    const compScene = new THREE.Scene();
    const uniforms = {
      tScene: { value: sceneRT.texture }, tBloom: { value: bRT1.texture },
      uTime: { value: 0 }, uSpeed: { value: 0 }, uTurnVel: { value: 0 },
      uExposure: { value: 1.05 }, uBloom: { value: 0.28 }, uMotionBlur: { value: 1.0 },
      uRTEnabled: { value: gpuInfo.rtCapable ? 1.0 : 0.0 }, uRTSteps: { value: gpuInfo.rtSteps || 12 },
      uHitFlash: { value: 0 }, uStormTint: { value: 0 }, uResolution: { value: new THREE.Vector2(width, height) },
      uLift: { value: new THREE.Vector3(...LUT_PRESETS[0].lift) },
      uGamma: { value: new THREE.Vector3(...LUT_PRESETS[0].gamma) },
      uGain: { value: new THREE.Vector3(...LUT_PRESETS[0].gain) },
      uSat: { value: LUT_PRESETS[0].sat }, uContrast: { value: LUT_PRESETS[0].contrast }
    };
    compScene.add(new THREE.Mesh(quadGeo, new THREE.ShaderMaterial({
      uniforms, depthTest: false, depthWrite: false,
      vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0,1); }`,
      fragmentShader: `varying vec2 vUv; uniform sampler2D tScene; uniform sampler2D tBloom; uniform float uTime; uniform float uSpeed; uniform float uTurnVel; uniform float uExposure; uniform float uBloom; uniform float uMotionBlur; uniform float uRTEnabled; uniform float uRTSteps; uniform float uHitFlash; uniform float uStormTint; uniform vec2 uResolution; uniform vec3 uLift; uniform vec3 uGamma; uniform vec3 uGain; uniform float uSat; uniform float uContrast;
        vec3 aces(vec3 x){ return clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14),0.0,1.0); }
        // Multi-surface Screen-Space Contact AO (darkens base of buildings, ramps, roads & trees!)
        vec3 applyContactAO(vec2 uv, vec3 c){
          vec2 px = 1.0 / max(vec2(1.0), uResolution);
          float l0 = dot(c, vec3(0.2126,0.7152,0.0722));
          float ao = 0.0;
          ao += max(0.0, l0 - dot(texture2D(tScene, uv + vec2(px.x*3.0, px.y*3.0)).rgb, vec3(0.2126,0.7152,0.0722)));
          ao += max(0.0, l0 - dot(texture2D(tScene, uv + vec2(-px.x*3.0, px.y*3.0)).rgb, vec3(0.2126,0.7152,0.0722)));
          ao += max(0.0, l0 - dot(texture2D(tScene, uv + vec2(0.0, px.y*6.0)).rgb, vec3(0.2126,0.7152,0.0722)));
          return c * (1.0 - clamp(ao * 0.42, 0.0, 0.22));
        }
        // WebGL2 RT-Hybrid Screen-Space Reflections: water + damp asphalt roads + brushed metal/glass!
        vec3 applyRT(vec2 uv, vec3 bc){
          float lum = dot(bc, vec3(0.2126,0.7152,0.0722));
          float blueMask = smoothstep(0.02, 0.14, bc.b - bc.r * 0.8) * smoothstep(0.54, 0.14, uv.y) * smoothstep(0.88, 0.12, lum);
          // Glossy wet asphalt / steel / glass mask (restricted below horizon & away from player torso!)
          float sat = max(bc.r, max(bc.g, bc.b)) - min(bc.r, min(bc.g, bc.b));
          float roadMask = smoothstep(0.36, 0.06, uv.y) * smoothstep(0.22, 0.04, sat) * smoothstep(0.03, 0.10, lum) * smoothstep(0.46, 0.20, lum);
          float reflMask = clamp(blueMask * 1.1 + roadMask * 0.32, 0.0, 1.0);
          if (reflMask < 0.02) return bc;
          float my = clamp(1.02 - uv.y, 0.02, 0.98), st = max(6.0, min(16.0, uRTSteps));
          float rip = sin(uv.x * 160.0 + uTime * 2.5) * 0.0022 * blueMask;
          vec3 acc = vec3(0.0); float ws = 0.0;
          for (int i = 0; i < 16; i++) {
            if (float(i) >= st) break;
            float t = float(i) / max(1.0, st - 1.0), w = exp(-t * 1.65);
            acc += texture2D(tScene, vec2(clamp(uv.x + rip, 0.002, 0.998), clamp(mix(my, 0.56, t * 0.28), 0.02, 0.98))).rgb * w; ws += w;
          }
          float fr = 0.20 + 0.80 * pow(1.0 - clamp((0.52 - uv.y) / 0.52, 0.0, 1.0), 2.1);
          return mix(bc, bc * 0.72 + (acc / max(0.001, ws)) * 0.96, reflMask * fr * 0.62);
        }
        void main(){
          vec2 dir = vUv - vec2(0.5); float rad = length(dir);
          float ba = uMotionBlur * clamp(uSpeed * 0.0024 * smoothstep(0.28, 0.95, rad), 0.0, 0.0065);
          vec2 sv = dir * ba + vec2(uTurnVel * 0.0028 * uMotionBlur, 0.0);
          vec3 col = vec3(0.0);
          if (uMotionBlur > 0.01 && (ba > 0.0003 || abs(uTurnVel) > 0.06)) {
            for (int i = 0; i < 5; i++) col += texture2D(tScene, clamp(vUv + sv * ((float(i)/4.0) - 0.5) * 2.0, 0.001, 0.999)).rgb;
            col /= 5.0;
          } else col = texture2D(tScene, vUv).rgb;
          col = applyContactAO(vUv, col);
          if (uRTEnabled > 0.5) col = applyRT(vUv, col);
          col = aces((col + texture2D(tBloom, vUv).rgb * uBloom) * uExposure);
          col = pow(max(vec3(0.0001), max(vec3(0.0), col + uLift * 0.4 * (1.0 - col))), vec3(1.0) / max(vec3(0.2), uGamma)) * uGain;
          col = max(vec3(0.0), (mix(vec3(dot(col, vec3(0.2126,0.7152,0.0722))), col, uSat) - 0.5) * uContrast + 0.5);
          col *= (1.0 - smoothstep(0.58, 1.08, rad) * 0.14);
          col = mix(col, vec3(0.55, 0.18, 0.85), clamp(uStormTint * (0.18 + smoothstep(0.25, 0.88, rad) * 0.34), 0.0, 0.52));
          col = mix(col, vec3(1.0, 0.15, 0.20), clamp(uHitFlash * smoothstep(0.22, 0.86, rad), 0.0, 0.55));
          gl_FragColor = vec4(pow(clamp(col, 0.0, 1.0), vec3(1.0 / 2.2)), 1.0);
        }`
    })));

    return {
      uniforms,
      resize(w, h) {
        sceneRT.dispose(); bRT1.dispose(); bRT2.dispose();
        sceneRT = mk(w, h); bRT1 = mk(w * 0.35, h * 0.35); bRT2 = mk(w * 0.35, h * 0.35);
        brightMat.uniforms.tScene.value = uniforms.tScene.value = sceneRT.texture;
        uniforms.tBloom.value = bRT1.texture;
        uniforms.uResolution.value.set(w, h);
      },
      applyPreset(p) {
        uniforms.uLift.value.set(...p.lift); uniforms.uGamma.value.set(...p.gamma);
        uniforms.uGain.value.set(...p.gain); uniforms.uSat.value = p.sat; uniforms.uContrast.value = p.contrast;
      },
      render(scene, camera) {
        renderer.setRenderTarget(sceneRT); renderer.clear(); renderer.render(scene, camera);
        renderer.setRenderTarget(bRT1); renderer.render(brightScene, quadCam);
        blurMat.uniforms.tInput.value = bRT1.texture; blurMat.uniforms.uDir.value.set(1.4/Math.max(1,bRT1.width), 0);
        renderer.setRenderTarget(bRT2); renderer.render(blurScene, quadCam);
        blurMat.uniforms.tInput.value = bRT2.texture; blurMat.uniforms.uDir.value.set(0, 1.4/Math.max(1,bRT1.height));
        renderer.setRenderTarget(bRT1); renderer.render(blurScene, quadCam);
        renderer.setRenderTarget(null); renderer.render(compScene, quadCam);
      }
    };
  }

  window.XonoliteBRGFX = { LUT_PRESETS, detectGPU, fbm, hash2, createPBRLibrary, buildSkyEnvMap, createSkyDome, createOceanPlane, createAmbientParticles, createGPUParticlePool, createPostPipeline };
})();
