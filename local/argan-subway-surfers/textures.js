(function () {
  'use strict';

  // Fast deterministic 2D hash + value noise for procedural PBR grain & bumps
  function hash2(x, y, seed) {
    let n = (x * 374761393 + y * 668265263 + seed * 1442695041) | 0;
    n = (n ^ (n >>> 13)) * 1274126177;
    n = n ^ (n >>> 16);
    return (n >>> 0) / 4294967295;
  }

  function smoothNoise(x, y, period, seed) {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const xf = x - xi;
    const yf = y - yi;
    const u = xf * xf * (3 - 2 * xf);
    const v = yf * yf * (3 - 2 * yf);
    const x0 = ((xi % period) + period) % period;
    const x1 = (x0 + 1) % period;
    const y0 = ((yi % period) + period) % period;
    const y1 = (y0 + 1) % period;
    const a = hash2(x0, y0, seed);
    const b = hash2(x1, y0, seed);
    const c = hash2(x0, y1, seed);
    const d = hash2(x1, y1, seed);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  }

  function fbmTile(x, y, size, baseFreq, octaves, seed) {
    let val = 0;
    let amp = 0.5;
    let norm = 0;
    let freq = baseFreq;
    for (let o = 0; o < octaves; o++) {
      val += amp * smoothNoise((x / size) * freq, (y / size) * freq, freq, seed + o * 31);
      norm += amp;
      amp *= 0.5;
      freq *= 2;
    }
    return val / norm;
  }

  function makeCanvas(w, h) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  }

  function rRectPath(ctx, x, y, w, h, r) {
    const rr = Math.min(r, w * 0.5, h * 0.5);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.lineTo(x + w - rr, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
    ctx.lineTo(x + w, y + h - rr);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
    ctx.lineTo(x + rr, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
    ctx.lineTo(x, y + rr);
    ctx.quadraticCurveTo(x, y, x + rr, y);
    ctx.closePath();
  }

  function fillGrainTile(size, baseR, baseG, baseB, amp, baseFreq, seed, bumpScale) {
    const colC = makeCanvas(size, size);
    const bumpC = makeCanvas(size, size);
    const cg = colC.getContext('2d');
    const bg = bumpC.getContext('2d');
    const cImg = cg.createImageData(size, size);
    const bImg = bg.createImageData(size, size);
    const cd = cImg.data;
    const bd = bImg.data;

    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const idx = (y * size + x) * 4;
        const n = fbmTile(x, y, size, baseFreq, 3, seed);
        const micro = hash2(x, y, seed + 99) * 0.18;
        const h = Math.max(0, Math.min(1, n * 0.85 + micro));
        const delta = (h - 0.5) * amp;
        cd[idx] = Math.max(0, Math.min(255, baseR + delta));
        cd[idx + 1] = Math.max(0, Math.min(255, baseG + delta));
        cd[idx + 2] = Math.max(0, Math.min(255, baseB + delta));
        cd[idx + 3] = 255;

        const bv = Math.max(0, Math.min(255, 128 + (h - 0.5) * (bumpScale || 210)));
        bd[idx] = bd[idx + 1] = bd[idx + 2] = bv;
        bd[idx + 3] = 255;
      }
    }
    cg.putImageData(cImg, 0, 0);
    bg.putImageData(bImg, 0, 0);
    return { colC, bumpC };
  }

  function paintGraffitiTag(ctx, text, x, y, angle, size, fillCol, outlineCol, accentCol) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    // Paint splatters behind tag
    for (let i = 0; i < 14; i++) {
      const sx = (hash2(i, 3, 17) - 0.5) * size * 3.8;
      const sy = (hash2(i, 9, 29) - 0.5) * size * 1.3;
      const sr = 3 + hash2(i, 5, 41) * 9;
      ctx.fillStyle = i % 2 === 0 ? accentCol : outlineCol;
      ctx.globalAlpha = 0.55;
      ctx.beginPath();
      ctx.arc(sx, sy, sr, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.font = `900 ${size}px "Arial Black", Impact, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // 3D drop shadow
    ctx.fillStyle = '#070a14';
    ctx.fillText(text, 5, 6);

    // Outer heavy stroke
    ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(6, size * 0.22);
    ctx.strokeStyle = outlineCol;
    ctx.strokeText(text, 0, 0);

    // Gradient fill
    const grd = ctx.createLinearGradient(0, -size * 0.5, 0, size * 0.5);
    grd.addColorStop(0, '#ffffff');
    grd.addColorStop(0.28, fillCol);
    grd.addColorStop(1, accentCol);
    ctx.fillStyle = grd;
    ctx.fillText(text, 0, 0);
    ctx.restore();
  }

  function createAll(renderer) {
    const aniso = Math.min(8, (renderer && renderer.capabilities && renderer.capabilities.getMaxAnisotropy()) || 4);

    function toTex(canvas, rx, ry, isColor) {
      const tex = new THREE.CanvasTexture(canvas);
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(rx || 1, ry || 1);
      tex.anisotropy = aniso;
      if (isColor && THREE.sRGBEncoding) tex.encoding = THREE.sRGBEncoding;
      return tex;
    }

    // 1. Concrete & Metal Base Tiles (shared + bump)
    const concTile = fillGrainTile(256, 128, 134, 144, 46, 12, 11, 190);
    const concMap = toTex(concTile.colC, 2, 2, true);
    const concBump = toTex(concTile.bumpC, 2, 2, false);

    const metalC = makeCanvas(256, 256);
    const metalB = makeCanvas(256, 256);
    {
      const g = metalC.getContext('2d');
      const bg = metalB.getContext('2d');
      g.fillStyle = '#9aa5b5';
      g.fillRect(0, 0, 256, 256);
      bg.fillStyle = '#808080';
      bg.fillRect(0, 0, 256, 256);
      for (let y = 0; y < 256; y++) {
        const s = (hash2(y, 1, 7) - 0.5) * 26;
        const c = Math.max(95, Math.min(210, 155 + s)) | 0;
        g.fillStyle = `rgb(${c},${c + 4},${c + 10})`;
        g.fillRect(0, y, 256, 1);
        const bc = Math.max(80, Math.min(180, 128 + s * 1.5)) | 0;
        bg.fillStyle = `rgb(${bc},${bc},${bc})`;
        bg.fillRect(0, y, 256, 1);
      }
      // Panel seams & rivets
      g.strokeStyle = 'rgba(25,32,45,0.45)';
      g.lineWidth = 2;
      g.strokeRect(1, 1, 254, 126);
      g.strokeRect(1, 129, 254, 126);
      bg.strokeStyle = '#303030';
      bg.lineWidth = 3;
      bg.strokeRect(1, 1, 254, 126);
      bg.strokeRect(1, 129, 254, 126);
    }
    const metalMap = toTex(metalC, 2, 2, true);
    const metalBump = toTex(metalB, 2, 2, false);

    // Wood grain for railway sleepers & station benches
    const woodC = makeCanvas(256, 128);
    const woodB = makeCanvas(256, 128);
    {
      const g = woodC.getContext('2d');
      const bg = woodB.getContext('2d');
      g.fillStyle = '#5c4029';
      g.fillRect(0, 0, 256, 128);
      bg.fillStyle = '#808080';
      bg.fillRect(0, 0, 256, 128);
      for (let y = 0; y < 128; y += 2) {
        const v = Math.sin(y * 0.28) * 14 + (hash2(1, y, 53) - 0.5) * 18;
        g.fillStyle = `rgb(${Math.max(45, 92 + v) | 0},${Math.max(30, 64 + v * 0.7) | 0},${Math.max(18, 41 + v * 0.5) | 0})`;
        g.fillRect(0, y, 256, 2);
        const bv = Math.max(60, Math.min(200, 128 + v * 2.2)) | 0;
        bg.fillStyle = `rgb(${bv},${bv},${bv})`;
        bg.fillRect(0, y, 256, 2);
      }
    }

    // 2. Trackbed Ballast (crushed stone + sleepers + oil streaks)
    const trackC = makeCanvas(512, 512);
    const trackB = makeCanvas(512, 512);
    const trackR = makeCanvas(512, 512);
    {
      const cg = trackC.getContext('2d');
      const bg = trackB.getContext('2d');
      const rg = trackR.getContext('2d');

      const gravelTile = fillGrainTile(128, 76, 82, 95, 62, 24, 303, 240);
      const patC = cg.createPattern(gravelTile.colC, 'repeat');
      const patB = bg.createPattern(gravelTile.bumpC, 'repeat');
      cg.fillStyle = patC;
      cg.fillRect(0, 0, 512, 512);
      bg.fillStyle = patB;
      bg.fillRect(0, 0, 512, 512);
      rg.fillStyle = '#d8d8d8';
      rg.fillRect(0, 0, 512, 512);

      // Angular ballast pebbles for macro relief
      for (let i = 0; i < 900; i++) {
        const px = hash2(i, 1, 77) * 512;
        const py = hash2(i, 2, 77) * 512;
        const rw = 3 + hash2(i, 3, 77) * 6;
        const rh = 2 + hash2(i, 4, 77) * 5;
        const shade = 55 + Math.floor(hash2(i, 5, 77) * 65);
        cg.fillStyle = `rgb(${shade},${shade + 4},${shade + 10})`;
        cg.fillRect(px, py, rw, rh);
        const bVal = 110 + Math.floor(hash2(i, 6, 77) * 120);
        bg.fillStyle = `rgb(${bVal},${bVal},${bVal})`;
        bg.fillRect(px, py, rw, rh);
      }

      // 3 Lanes at x = 68, 256, 444 (matching LANE_X across width 10.8)
      const laneCenters = [68, 256, 444];
      for (const lx of laneCenters) {
        // Dark grease / diesel drip stripe down track center
        const oil = cg.createLinearGradient(lx - 44, 0, lx + 44, 0);
        oil.addColorStop(0, 'rgba(15,18,28,0)');
        oil.addColorStop(0.5, 'rgba(15,18,28,0.52)');
        oil.addColorStop(1, 'rgba(15,18,28,0)');
        cg.fillStyle = oil;
        cg.fillRect(lx - 44, 0, 88, 512);

        // Weathered sleepers & steel base plates painted cleanly beneath actual 3D rails
        for (let y = 16; y < 512; y += 64) {
          cg.fillStyle = 'rgba(20,16,12,0.55)';
          cg.fillRect(lx - 58, y + 2, 116, 22);
          cg.drawImage(woodC, lx - 56, y, 112, 18);
          bg.fillStyle = '#c8c8c8';
          bg.fillRect(lx - 56, y, 112, 18);
          // Iron rail tie plates + bolts
          cg.fillStyle = '#475569';
          cg.fillRect(lx - 38, y + 1, 14, 16);
          cg.fillRect(lx + 24, y + 1, 14, 16);
          bg.fillStyle = '#f0f0f0';
          bg.fillRect(lx - 38, y + 1, 14, 16);
          bg.fillRect(lx + 24, y + 1, 14, 16);
        }

        // Specular damp sheen along rail bed in roughness map
        rg.fillStyle = '#888888';
        rg.fillRect(lx - 36, 0, 10, 512);
        rg.fillRect(lx + 26, 0, 10, 512);
      }
    }

    // 3. Concrete Platform with Yellow Tactile Warning Strip
    const platC = makeCanvas(512, 512);
    const platB = makeCanvas(512, 512);
    {
      const cg = platC.getContext('2d');
      const bg = platB.getContext('2d');
      cg.fillStyle = cg.createPattern(concTile.colC, 'repeat');
      cg.fillRect(0, 0, 512, 512);
      bg.fillStyle = bg.createPattern(concTile.bumpC, 'repeat');
      bg.fillRect(0, 0, 512, 512);

      // Concrete expansion slab joints
      cg.strokeStyle = 'rgba(30,36,48,0.65)';
      cg.lineWidth = 4;
      bg.strokeStyle = '#383838';
      bg.lineWidth = 5;
      for (let y = 0; y <= 512; y += 128) {
        cg.beginPath(); cg.moveTo(0, y); cg.lineTo(512, y); cg.stroke();
        bg.beginPath(); bg.moveTo(0, y); bg.lineTo(512, y); bg.stroke();
      }
      cg.beginPath(); cg.moveTo(256, 0); cg.lineTo(256, 512); cg.stroke();
      bg.beginPath(); bg.moveTo(256, 0); bg.lineTo(256, 512); bg.stroke();

      // Tactile safety stripe on both U edges (so left & right curbs both have yellow edge strip cleanly)
      for (const edgeX of [0, 446]) {
        cg.fillStyle = '#eab308';
        cg.fillRect(edgeX, 0, 66, 512);
        cg.fillStyle = '#ca8a04';
        bg.fillStyle = '#e5e5e5';
        for (let ty = 8; ty < 512; ty += 16) {
          for (let tx = edgeX + 8; tx < edgeX + 58; tx += 16) {
            cg.beginPath(); cg.arc(tx, ty, 3.5, 0, Math.PI * 2); cg.fill();
            bg.beginPath(); bg.arc(tx, ty, 3.5, 0, Math.PI * 2); bg.fill();
          }
        }
      }
    }

    // 4. Concrete Depot Wall + Street Graffiti Murals
    const wallC = makeCanvas(1024, 256);
    const wallB = makeCanvas(1024, 256);
    {
      const cg = wallC.getContext('2d');
      const bg = wallB.getContext('2d');
      cg.fillStyle = cg.createPattern(concTile.colC, 'repeat');
      cg.fillRect(0, 0, 1024, 256);
      bg.fillStyle = bg.createPattern(concTile.bumpC, 'repeat');
      bg.fillRect(0, 0, 1024, 256);

      // Vertical formwork joints + recessed panels
      for (let x = 0; x < 1024; x += 256) {
        cg.strokeStyle = 'rgba(20,25,38,0.55)';
        cg.lineWidth = 4;
        cg.strokeRect(x + 2, 2, 252, 252);
        bg.strokeStyle = '#323232';
        bg.lineWidth = 5;
        bg.strokeRect(x + 2, 2, 252, 252);
      }

      // Lower weathering soot gradient
      const soot = cg.createLinearGradient(0, 150, 0, 256);
      soot.addColorStop(0, 'rgba(15,20,30,0)');
      soot.addColorStop(1, 'rgba(15,20,30,0.68)');
      cg.fillStyle = soot;
      cg.fillRect(0, 150, 1024, 106);

      paintGraffitiTag(cg, 'ARGAN', 200, 128, -0.07, 68, '#00f0ff', '#0c1428', '#ff0088');
      paintGraffitiTag(cg, 'METRO', 540, 134, 0.05, 64, '#ffd426', '#1e0a3c', '#ff5500');
      paintGraffitiTag(cg, 'SURF', 850, 122, -0.06, 66, '#22d65e', '#0a1f1c', '#00f0ff');
    }

    // 5. Four Detailed Train Liveries
    const trainDefs = [
      { body: '#1565c0', bodyDark: '#0d3b75', stripe: '#ffd426', accent: '#00f0ff', tag: 'ARGAN', dest: 'ARGAN METRO', bodyHex: 0x1565c0 },
      { body: '#c62828', bodyDark: '#781212', stripe: '#00e5ff', accent: '#ffeb3b', tag: 'SURF', dest: 'EXPRESS 01', bodyHex: 0xc62828 },
      { body: '#15803d', bodyDark: '#0b4a22', stripe: '#facc15', accent: '#38bdf8', tag: 'METRO', dest: 'CENTRUM', bodyHex: 0x15803d },
      { body: '#ea580c', bodyDark: '#8c2d04', stripe: '#f8fafc', accent: '#00f0ff', tag: 'TURBO', dest: 'TURBO LINE', bodyHex: 0xea580c }
    ];

    const trains = trainDefs.map((def, idx) => {
      // Side map + bump + roughness (1024x512)
      const sC = makeCanvas(1024, 512);
      const sB = makeCanvas(1024, 512);
      const sR = makeCanvas(1024, 512);
      const cg = sC.getContext('2d');
      const bg = sB.getContext('2d');
      const rg = sR.getContext('2d');

      // Upper body paint & lower brushed stainless steel skirt
      const bodyGrad = cg.createLinearGradient(0, 0, 0, 310);
      bodyGrad.addColorStop(0, def.body);
      bodyGrad.addColorStop(0.75, def.body);
      bodyGrad.addColorStop(1, def.bodyDark);
      cg.fillStyle = bodyGrad;
      cg.fillRect(0, 0, 1024, 315);

      const steelGrad = cg.createLinearGradient(0, 315, 0, 512);
      steelGrad.addColorStop(0, '#cbd5e1');
      steelGrad.addColorStop(0.55, '#94a3b8');
      steelGrad.addColorStop(1, '#475569');
      cg.fillStyle = steelGrad;
      cg.fillRect(0, 315, 1024, 197);

      bg.fillStyle = '#808080';
      bg.fillRect(0, 0, 1024, 512);
      rg.fillStyle = '#909090';
      rg.fillRect(0, 0, 1024, 315);
      rg.fillStyle = '#484848';
      rg.fillRect(0, 315, 1024, 197);

      // Corrugated horizontal stainless flutes along lower skirt
      for (let y = 326; y < 480; y += 14) {
        cg.fillStyle = 'rgba(255,255,255,0.28)';
        cg.fillRect(0, y, 1024, 4);
        cg.fillStyle = 'rgba(15,23,42,0.38)';
        cg.fillRect(0, y + 6, 1024, 4);
        bg.fillStyle = '#c8c8c8';
        bg.fillRect(0, y, 1024, 6);
        bg.fillStyle = '#424242';
        bg.fillRect(0, y + 7, 1024, 5);
      }

      // Dual livery racing stripe + thin pinstripe
      cg.fillStyle = def.stripe;
      cg.fillRect(0, 270, 1024, 28);
      cg.fillStyle = def.accent;
      cg.fillRect(0, 302, 1024, 8);

      // Vertical panel seams + rivets
      for (let x = 0; x <= 1024; x += 256) {
        cg.fillStyle = 'rgba(0,0,0,0.28)';
        cg.fillRect(x, 0, 3, 512);
        bg.fillStyle = '#383838';
        bg.fillRect(x, 0, 4, 512);
      }

      // Twin passenger double doors (at x=210 and x=690)
      const doors = [210, 690];
      for (const dx of doors) {
        rRectPath(cg, dx, 48, 124, 426, 10);
        cg.fillStyle = '#cbd5e1';
        cg.fill();
        cg.lineWidth = 4;
        cg.strokeStyle = '#1e293b';
        cg.stroke();

        rRectPath(bg, dx, 48, 124, 426, 10);
        bg.fillStyle = '#555555';
        bg.fill();
        bg.lineWidth = 6;
        bg.strokeStyle = '#242424';
        bg.stroke();

        // Center door rubber seal
        cg.fillStyle = '#0f172a';
        cg.fillRect(dx + 59, 50, 6, 422);
        bg.fillStyle = '#202020';
        bg.fillRect(dx + 58, 50, 8, 422);

        // Two door windows
        for (const wx of [dx + 12, dx + 70]) {
          rRectPath(cg, wx, 74, 42, 138, 8);
          cg.fillStyle = '#0f172a';
          cg.fill();
          cg.lineWidth = 3;
          cg.strokeStyle = '#020617';
          cg.stroke();
          // Reflective glass highlight
          cg.fillStyle = 'rgba(148, 226, 255, 0.34)';
          cg.beginPath();
          cg.moveTo(wx + 4, 84);
          cg.lineTo(wx + 24, 78);
          cg.lineTo(wx + 8, 198);
          cg.closePath();
          cg.fill();
          rg.fillStyle = '#1e1e1e';
          rg.fillRect(wx, 74, 42, 138);
        }
      }

      // Passenger panoramic windows (left, middle, right bays)
      const bays = [42, 375, 520, 855];
      for (const bx of bays) {
        const bw = 128;
        // Rubber gasket recess
        rRectPath(cg, bx - 5, 72, bw + 10, 146, 14);
        cg.fillStyle = '#090d16';
        cg.fill();
        rRectPath(bg, bx - 5, 72, bw + 10, 146, 14);
        bg.fillStyle = '#2e2e2e';
        bg.fill();

        // Window interior depth + sky reflection
        const winGrad = cg.createLinearGradient(bx, 78, bx, 212);
        winGrad.addColorStop(0, '#1e3a5f');
        winGrad.addColorStop(0.55, '#0f1e36');
        winGrad.addColorStop(1, '#2c5282');
        rRectPath(cg, bx, 78, bw, 134, 10);
        cg.fillStyle = winGrad;
        cg.fill();

        // Subway hand pole & interior light
        cg.fillStyle = 'rgba(255, 240, 185, 0.22)';
        cg.fillRect(bx + 10, 82, bw - 20, 26);
        cg.fillStyle = 'rgba(226, 232, 240, 0.32)';
        cg.fillRect(bx + bw * 0.5, 80, 4, 130);

        // Diagonal specular reflection glint
        cg.fillStyle = 'rgba(190, 242, 255, 0.25)';
        cg.beginPath();
        cg.moveTo(bx + 12, 80);
        cg.lineTo(bx + 46, 80);
        cg.lineTo(bx + 16, 210);
        cg.lineTo(bx + 2, 210);
        cg.closePath();
        cg.fill();

        rg.fillStyle = '#1c1c1c';
        rg.fillRect(bx, 78, bw, 134);
      }

      // Graffiti street art sprayed on lower stainless panels
      paintGraffitiTag(cg, def.tag, 495, 405, -0.04, 72, def.stripe, '#0a0f1f', def.accent);
      if (idx % 2 === 0) {
        paintGraffitiTag(cg, '01', 918, 402, 0.08, 54, def.accent, '#0a0f1f', '#ffffff');
      }

      // Front Cab (512x512) with Emissive Headlights & LED Matrix
      const fC = makeCanvas(512, 512);
      const fB = makeCanvas(512, 512);
      const fE = makeCanvas(512, 512);
      const fcg = fC.getContext('2d');
      const fbg = fB.getContext('2d');
      const feg = fE.getContext('2d');

      fcg.fillStyle = def.body;
      fcg.fillRect(0, 0, 512, 512);
      fcg.fillStyle = def.bodyDark;
      fcg.fillRect(0, 360, 512, 152);
      fbg.fillStyle = '#808080';
      fbg.fillRect(0, 0, 512, 512);
      feg.fillStyle = '#000000';
      feg.fillRect(0, 0, 512, 512);

      // Roof brow shadow
      fcg.fillStyle = '#94a3b8';
      fcg.fillRect(0, 0, 512, 34);

      // LED Destination Header Board
      rRectPath(fcg, 118, 44, 276, 48, 8);
      fcg.fillStyle = '#050814';
      fcg.fill();
      fcg.strokeStyle = '#334155';
      fcg.lineWidth = 4;
      fcg.stroke();
      fcg.fillStyle = '#fbbf24';
      fcg.font = '900 26px monospace';
      fcg.textAlign = 'center';
      fcg.textBaseline = 'middle';
      fcg.fillText(def.dest, 256, 69);

      feg.fillStyle = '#f59e0b';
      feg.font = '900 26px monospace';
      feg.textAlign = 'center';
      feg.textBaseline = 'middle';
      feg.fillText(def.dest, 256, 69);

      // Split Panoramic Locomotive Windshields
      for (const wx of [48, 272]) {
        rRectPath(fcg, wx - 6, 110, 204, 154, 14);
        fcg.fillStyle = '#090d16';
        fcg.fill();
        rRectPath(fbg, wx - 6, 110, 204, 154, 14);
        fbg.fillStyle = '#323232';
        fbg.fill();

        const wGrad = fcg.createLinearGradient(wx, 116, wx, 256);
        wGrad.addColorStop(0, '#0f294a');
        wGrad.addColorStop(0.5, '#071426');
        wGrad.addColorStop(1, '#1e3a5f');
        rRectPath(fcg, wx, 116, 192, 142, 10);
        fcg.fillStyle = wGrad;
        fcg.fill();

        // Sky reflection sweep & wiper arm
        fcg.fillStyle = 'rgba(186, 230, 253, 0.25)';
        fcg.beginPath();
        fcg.moveTo(wx + 12, 120);
        fcg.lineTo(wx + 88, 120);
        fcg.lineTo(wx + 24, 252);
        fcg.lineTo(wx + 4, 252);
        fcg.closePath();
        fcg.fill();

        fcg.strokeStyle = '#0f172a';
        fcg.lineWidth = 5;
        fcg.beginPath();
        fcg.moveTo(wx + 140, 256);
        fcg.lineTo(wx + 88, 152);
        fcg.stroke();
      }

      // Livery stripes across cab nose + emergency door outline
      fcg.fillStyle = def.stripe;
      fcg.fillRect(0, 282, 512, 26);
      fcg.fillStyle = def.accent;
      fcg.fillRect(0, 312, 512, 9);

      // Corrugated center intake grille
      rRectPath(fcg, 190, 336, 132, 96, 8);
      fcg.fillStyle = '#1e293b';
      fcg.fill();
      for (let gy = 346; gy < 424; gy += 12) {
        fcg.fillStyle = '#475569';
        fcg.fillRect(202, gy, 108, 6);
        fbg.fillStyle = '#303030';
        fbg.fillRect(202, gy + 5, 108, 6);
      }

      // Dual Projector Headlights & Red Marker Tail Lights
      for (const hx of [82, 430]) {
        // Chrome housing
        fcg.fillStyle = '#e2e8f0';
        fcg.beginPath(); fcg.arc(hx, 384, 34, 0, Math.PI * 2); fcg.fill();
        fcg.fillStyle = '#fffde7';
        fcg.beginPath(); fcg.arc(hx, 384, 27, 0, Math.PI * 2); fcg.fill();
        feg.fillStyle = '#fff59d';
        feg.beginPath(); feg.arc(hx, 384, 27, 0, Math.PI * 2); feg.fill();
        // Marker lights above
        fcg.fillStyle = '#ef4444';
        fcg.beginPath(); fcg.arc(hx, 334, 11, 0, Math.PI * 2); fcg.fill();
        feg.fillStyle = '#ff2222';
        feg.beginPath(); feg.arc(hx, 334, 10, 0, Math.PI * 2); feg.fill();
      }

      // Red/white hazard buffer beam at bottom
      for (let bx = 0; bx < 512; bx += 32) {
        fcg.fillStyle = (bx / 32) % 2 === 0 ? '#dc2626' : '#f8fafc';
        fcg.fillRect(bx, 466, 32, 46);
      }

      // Corrugated Metallic Roof (512x256)
      const rC = makeCanvas(512, 256);
      const rB = makeCanvas(512, 256);
      const rcg = rC.getContext('2d');
      const rbg = rB.getContext('2d');
      rcg.fillStyle = '#cbd5e1';
      rcg.fillRect(0, 0, 512, 256);
      rbg.fillStyle = '#808080';
      rbg.fillRect(0, 0, 512, 256);
      // Longitudinal ribs along Z (roof mapped across U=X, V=Z)
      for (let rx = 24; rx < 490; rx += 22) {
        rcg.fillStyle = '#94a3b8';
        rcg.fillRect(rx, 0, 8, 256);
        rcg.fillStyle = '#e2e8f0';
        rcg.fillRect(rx + 8, 0, 6, 256);
        rbg.fillStyle = '#d0d0d0';
        rbg.fillRect(rx, 0, 10, 256);
      }
      // Dark center anti-slip walkway strip
      rcg.fillStyle = '#475569';
      rcg.fillRect(190, 0, 132, 256);
      // Transverse panel seams
      rcg.fillStyle = 'rgba(15,23,42,0.4)';
      rbg.fillStyle = '#353535';
      for (let ry = 0; ry < 256; ry += 64) {
        rcg.fillRect(0, ry, 512, 3);
        rbg.fillRect(0, ry, 512, 4);
      }

      return {
        bodyHex: def.bodyHex,
        matSide: new THREE.MeshStandardMaterial({
          map: toTex(sC, 1, 1, true),
          bumpMap: toTex(sB, 1, 1, false),
          bumpScale: 0.04,
          roughnessMap: toTex(sR, 1, 1, false),
          metalness: 0.35,
          roughness: 0.55
        }),
        matFront: new THREE.MeshStandardMaterial({
          map: toTex(fC, 1, 1, true),
          bumpMap: toTex(fB, 1, 1, false),
          bumpScale: 0.035,
          emissive: new THREE.Color(0xffffff),
          emissiveMap: toTex(fE, 1, 1, true),
          emissiveIntensity: 0.95,
          metalness: 0.3,
          roughness: 0.45
        }),
        matRoof: new THREE.MeshStandardMaterial({
          map: toTex(rC, 1, 3, true),
          bumpMap: toTex(rB, 1, 3, false),
          bumpScale: 0.04,
          metalness: 0.45,
          roughness: 0.55
        }),
        matBody: new THREE.MeshStandardMaterial({
          color: def.bodyHex,
          map: metalMap,
          bumpMap: metalBump,
          bumpScale: 0.025,
          metalness: 0.4,
          roughness: 0.45
        })
      };
    });

    // 6. Diamond-Plate Safety Yellow Steel Ramp
    const rampC = makeCanvas(256, 512);
    const rampB = makeCanvas(256, 512);
    {
      const cg = rampC.getContext('2d');
      const bg = rampB.getContext('2d');
      cg.fillStyle = '#eab308';
      cg.fillRect(0, 0, 256, 512);
      bg.fillStyle = '#707070';
      bg.fillRect(0, 0, 256, 512);
      // Black/Yellow caution edge stripes
      for (let y = 0; y < 512; y += 32) {
        cg.fillStyle = (y / 32) % 2 === 0 ? '#111827' : '#facc15';
        cg.fillRect(0, y, 22, 32);
        cg.fillRect(234, y, 22, 32);
      }
      // Scuffed metallic wear center track
      const wear = cg.createLinearGradient(60, 0, 196, 0);
      wear.addColorStop(0, 'rgba(148,163,184,0)');
      wear.addColorStop(0.5, 'rgba(203,213,225,0.45)');
      wear.addColorStop(1, 'rgba(148,163,184,0)');
      cg.fillStyle = wear;
      cg.fillRect(55, 0, 146, 512);

      // Raised diamond-plate lugs
      for (let y = 10; y < 512; y += 20) {
        for (let x = 32; x < 224; x += 20) {
          const alt = ((x + y) / 20) % 2 === 0;
          cg.save();
          cg.translate(x, y);
          cg.rotate(alt ? Math.PI / 4 : -Math.PI / 4);
          cg.fillStyle = 'rgba(255,255,255,0.35)';
          cg.fillRect(-5, -2, 10, 4);
          cg.restore();

          bg.save();
          bg.translate(x, y);
          bg.rotate(alt ? Math.PI / 4 : -Math.PI / 4);
          bg.fillStyle = '#f0f0f0';
          bg.fillRect(-5, -2.5, 10, 5);
          bg.restore();
        }
      }
    }

    // 7. Retro-Reflective Hazard Barricade Texture
    const hazC = makeCanvas(512, 256);
    const hazB = makeCanvas(512, 256);
    {
      const cg = hazC.getContext('2d');
      const bg = hazB.getContext('2d');
      cg.fillStyle = '#f1f5f9';
      cg.fillRect(0, 0, 512, 256);
      cg.fillStyle = '#dc2626';
      for (let x = -256; x < 768; x += 96) {
        cg.beginPath();
        cg.moveTo(x, 0);
        cg.lineTo(x + 48, 0);
        cg.lineTo(x + 304, 256);
        cg.lineTo(x + 256, 256);
        cg.closePath();
        cg.fill();
      }
      // Edge border & corner bolts
      cg.strokeStyle = '#334155';
      cg.lineWidth = 10;
      cg.strokeRect(5, 5, 502, 246);
      bg.fillStyle = '#808080';
      bg.fillRect(0, 0, 512, 256);
      bg.strokeStyle = '#404040';
      bg.lineWidth = 12;
      bg.strokeRect(6, 6, 500, 244);
      for (let bx of [24, 488]) {
        for (let by of [24, 232]) {
          cg.fillStyle = '#94a3b8';
          cg.beginPath(); cg.arc(bx, by, 7, 0, Math.PI * 2); cg.fill();
          bg.fillStyle = '#ffffff';
          bg.beginPath(); bg.arc(bx, by, 7, 0, Math.PI * 2); bg.fill();
        }
      }
      // Subtle diagonal scuff scratches
      cg.strokeStyle = 'rgba(20,25,35,0.22)';
      cg.lineWidth = 2;
      for (let i = 0; i < 18; i++) {
        const sx = hash2(i, 1, 61) * 480;
        const sy = hash2(i, 2, 61) * 230;
        cg.beginPath(); cg.moveTo(sx, sy); cg.lineTo(sx + 28, sy - 10); cg.stroke();
      }
    }

    // 8. Four Architectural Urban Building Facades (Brick, Glass Skyscraper, Limestone, Loft)
    const bldgConfigs = [
      { type: 'brick', base: '#9e4736', mortar: '#d6ccc2', sill: '#cbd5e1', lit: '#ffdfa0' },
      { type: 'glass', base: '#1e3a5f', mortar: '#64748b', sill: '#94a3b8', lit: '#93c5fd' },
      { type: 'stone', base: '#c29b70', mortar: '#8d6e4e', sill: '#efe5d8', lit: '#ffe699' },
      { type: 'loft', base: '#475569', mortar: '#334155', sill: '#94a3b8', lit: '#fcd34d' }
    ];

    const matBuildings = bldgConfigs.map((cfg, bi) => {
      const bC = makeCanvas(512, 512);
      const bB = makeCanvas(512, 512);
      const bE = makeCanvas(512, 512);
      const cg = bC.getContext('2d');
      const bg = bB.getContext('2d');
      const eg = bE.getContext('2d');

      cg.fillStyle = cfg.base;
      cg.fillRect(0, 0, 512, 512);
      bg.fillStyle = '#909090';
      bg.fillRect(0, 0, 512, 512);
      eg.fillStyle = '#000000';
      eg.fillRect(0, 0, 512, 512);

      if (cfg.type === 'brick') {
        for (let y = 0; y < 512; y += 16) {
          cg.fillStyle = cfg.mortar;
          cg.fillRect(0, y, 512, 2);
          bg.fillStyle = '#404040';
          bg.fillRect(0, y, 512, 2);
          const off = ((y / 16) % 2) * 20;
          for (let x = off; x < 512; x += 40) {
            cg.fillStyle = cfg.mortar;
            cg.fillRect(x, y, 2, 16);
            bg.fillStyle = '#404040';
            bg.fillRect(x, y, 2, 16);
            const tint = (hash2(x, y, 12 + bi) - 0.5) * 28;
            cg.fillStyle = `rgba(${tint > 0 ? 255 : 0},${tint > 0 ? 200 : 0},${tint > 0 ? 150 : 0},${Math.abs(tint) / 220})`;
            cg.fillRect(x + 2, y + 2, 38, 14);
          }
        }
      } else {
        // Architectural panels & horizontal cornice belts
        for (let y = 0; y < 512; y += 64) {
          cg.fillStyle = cfg.mortar;
          cg.fillRect(0, y, 512, 6);
          bg.fillStyle = '#454545';
          bg.fillRect(0, y, 512, 6);
        }
        for (let x = 0; x < 512; x += 64) {
          cg.fillStyle = 'rgba(0,0,0,0.18)';
          cg.fillRect(x, 0, 3, 512);
          bg.fillStyle = '#555555';
          bg.fillRect(x, 0, 3, 512);
        }
      }

      // Recessed Windows + Lit / Unlit Variation + Sills
      const cols = 4;
      const rows = 8;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const wx = 24 + c * 124;
          const wy = 14 + r * 64;
          const ww = 80;
          const wh = 40;
          const isLit = hash2(c, r, 50 + bi) > 0.38;

          // Stone/steel sill & lintel
          cg.fillStyle = cfg.sill;
          cg.fillRect(wx - 4, wy + wh, ww + 8, 6);
          bg.fillStyle = '#dcdcdc';
          bg.fillRect(wx - 4, wy + wh, ww + 8, 6);

          // Window frame & glass
          cg.fillStyle = '#0f172a';
          cg.fillRect(wx - 2, wy - 2, ww + 4, wh + 4);
          bg.fillStyle = '#303030';
          bg.fillRect(wx, wy, ww, wh);

          cg.fillStyle = isLit ? cfg.lit : '#152238';
          cg.fillRect(wx, wy, ww, wh);
          if (isLit) {
            eg.fillStyle = cfg.lit;
            eg.fillRect(wx + 2, wy + 2, ww - 4, wh - 4);
          } else {
            // Sky reflection highlight on dark windows
            cg.fillStyle = 'rgba(147, 197, 253, 0.28)';
            cg.fillRect(wx + 4, wy + 4, 22, wh - 8);
          }
          // Window mullions
          cg.fillStyle = '#1e293b';
          cg.fillRect(wx + ww * 0.5 - 2, wy, 4, wh);
          cg.fillRect(wx, wy + wh * 0.5 - 1, ww, 3);
        }
      }

      return new THREE.MeshStandardMaterial({
        map: toTex(bC, 1, 2, true),
        bumpMap: toTex(bB, 1, 2, false),
        bumpScale: 0.05,
        emissive: new THREE.Color(0xffffff),
        emissiveMap: toTex(bE, 1, 2, true),
        emissiveIntensity: 0.12,
        roughness: cfg.type === 'glass' ? 0.25 : 0.78,
        metalness: cfg.type === 'glass' ? 0.55 : 0.08
      });
    });

    // 9. Embossed Gold Coin Medallion
    const coinC = makeCanvas(256, 256);
    const coinB = makeCanvas(256, 256);
    {
      const cg = coinC.getContext('2d');
      const bg = coinB.getContext('2d');
      const grd = cg.createRadialGradient(96, 96, 16, 128, 128, 128);
      grd.addColorStop(0, '#fff6a8');
      grd.addColorStop(0.55, '#ffd426');
      grd.addColorStop(1, '#c97a00');
      cg.fillStyle = grd;
      cg.fillRect(0, 0, 256, 256);

      bg.fillStyle = '#707070';
      bg.fillRect(0, 0, 256, 256);
      cg.strokeStyle = '#ffeb85';
      cg.lineWidth = 14;
      cg.beginPath(); cg.arc(128, 128, 102, 0, Math.PI * 2); cg.stroke();
      bg.strokeStyle = '#ececec';
      bg.lineWidth = 14;
      bg.beginPath(); bg.arc(128, 128, 102, 0, Math.PI * 2); bg.stroke();

      // Embossed center vertical bar / star relief
      cg.fillStyle = '#ffe97a';
      bg.fillStyle = '#ffffff';
      cg.fillRect(114, 72, 28, 112);
      bg.fillRect(114, 72, 28, 112);
    }

    return {
      trains,
      matBuildings,
      matTrack: new THREE.MeshStandardMaterial({
        map: toTex(trackC, 1, 3, true),
        bumpMap: toTex(trackB, 1, 3, false),
        bumpScale: 0.06,
        roughnessMap: toTex(trackR, 1, 3, false),
        roughness: 0.9,
        metalness: 0.08
      }),
      matPlatform: new THREE.MeshStandardMaterial({
        map: toTex(platC, 1, 4, true),
        bumpMap: toTex(platB, 1, 4, false),
        bumpScale: 0.04,
        roughness: 0.85,
        metalness: 0.05
      }),
      matWall: new THREE.MeshStandardMaterial({
        map: toTex(wallC, 2, 1, true),
        bumpMap: toTex(wallB, 2, 1, false),
        bumpScale: 0.045,
        roughness: 0.88,
        metalness: 0.04
      }),
      matRamp: new THREE.MeshStandardMaterial({
        map: toTex(rampC, 1, 1, true),
        bumpMap: toTex(rampB, 1, 1, false),
        bumpScale: 0.045,
        metalness: 0.45,
        roughness: 0.52
      }),
      matHazard: new THREE.MeshStandardMaterial({
        map: toTex(hazC, 1, 1, true),
        bumpMap: toTex(hazB, 1, 1, false),
        bumpScale: 0.035,
        metalness: 0.25,
        roughness: 0.42
      }),
      matConcrete: new THREE.MeshStandardMaterial({
        color: 0xb0b8c5,
        map: concMap,
        bumpMap: concBump,
        bumpScale: 0.04,
        roughness: 0.88,
        metalness: 0.04
      }),
      matDarkMetal: new THREE.MeshStandardMaterial({
        color: 0x2b3648,
        map: metalMap,
        bumpMap: metalBump,
        bumpScale: 0.03,
        metalness: 0.65,
        roughness: 0.42
      }),
      matSteelRail: new THREE.MeshStandardMaterial({
        color: 0xe2e8f0,
        metalness: 0.85,
        roughness: 0.24
      }),
      matWood: new THREE.MeshStandardMaterial({
        map: toTex(woodC, 1, 1, true),
        bumpMap: toTex(woodB, 1, 1, false),
        bumpScale: 0.04,
        roughness: 0.86,
        metalness: 0.04
      }),
      matCoin: new THREE.MeshStandardMaterial({
        color: 0xffd738,
        map: toTex(coinC, 1, 1, true),
        bumpMap: toTex(coinB, 1, 1, false),
        bumpScale: 0.04,
        emissive: 0x884400,
        emissiveIntensity: 0.35,
        metalness: 0.78,
        roughness: 0.22
      })
    };
  }

  window.SubwayTextures = { createAll };
})();
