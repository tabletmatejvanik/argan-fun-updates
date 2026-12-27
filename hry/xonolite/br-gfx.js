// Xonolite Royale — Procedural PBR Textures, Rayleigh/Mie Sky, GLSL Water, GPU Particles & RT-Hybrid Post
(function () {
  'use strict';

  const LUT_PRESETS = [
    { id: 'day',    label: 'DAYLIGHT', lift: [0.004, 0.006, 0.010], gamma: [1.02, 1.02, 1.01], gain: [1.04, 1.03, 1.00], sat: 1.15, contrast: 1.05, zenith: [0.10, 0.34, 0.78], horizon: [0.62, 0.80, 0.96], sun: [1.00, 0.94, 0.82], fog: 0x8cc0e8 },
    { id: 'gold',   label: 'GOLDEN',   lift: [0.012, 0.006, 0.002], gamma: [1.05, 1.01, 0.95], gain: [1.12, 1.00, 0.88], sat: 1.18, contrast: 1.08, zenith: [0.14, 0.24, 0.56], horizon: [0.95, 0.56, 0.34], sun: [1.00, 0.72, 0.38], fog: 0xd08862 },
    { id: 'storm',  label: 'STORM',    lift: [0.012, 0.004, 0.024], gamma: [1.00, 0.94, 1.08], gain: [1.04, 0.92, 1.18], sat: 1.12, contrast: 1.10, zenith: [0.09, 0.06, 0.22], horizon: [0.42, 0.16, 0.54], sun: [0.85, 0.58, 1.00], fog: 0x4b2a6e },
    { id: 'cyber',  label: 'CYBER',    lift: [0.000, 0.008, 0.020], gamma: [1.02, 1.03, 1.06], gain: [1.04, 1.04, 1.12], sat: 1.20, contrast: 1.08, zenith: [0.02, 0.06, 0.18], horizon: [0.16, 0.26, 0.48], sun: [0.55, 0.92, 1.00], fog: 0x1a2848 }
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
    try { const e = gl.getExtension('EXT_texture_filter_anisotropic'); if (e) maxAniso = Math.min(8, gl.getParameter(e.MAX_TEXTURE_MAX_ANISOTROPY_EXT) || 4); } catch (_) {}
    return { raw, shortName, rtCapable, tier, hasWebGPU, isSW, maxAniso, rtSteps: tier === 'ultra' ? 14 : (tier === 'high' ? 10 : 6) };
  }

  function hash2(x, y) { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123; return s - Math.floor(s); }
  function noise2(x, y) {
    const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
    const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
    const a = hash2(ix, iy), b = hash2(ix + 1, iy), c = hash2(ix, iy + 1), d = hash2(ix + 1, iy + 1);
    return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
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

  function heightToNormal(hData, S, strength) {
    const c = document.createElement('canvas'); c.width = c.height = S;
    const ctx = c.getContext('2d'), img = ctx.createImageData(S, S), d = img.data;
    for (let y = 0; y < S; y++) {
      const ym = (y - 1 + S) % S, yp = (y + 1) % S;
      for (let x = 0; x < S; x++) {
        const xm = (x - 1 + S) % S, xp = (x + 1) % S;
        const dx = (hData[y * S + xp] - hData[y * S + xm]) * strength;
        const dy = (hData[yp * S + x] - hData[ym * S + x]) * strength;
        const len = Math.hypot(dx, dy, 1), i = (y * S + x) * 4;
        d[i] = Math.round(((-dx / len) * 0.5 + 0.5) * 255);
        d[i + 1] = Math.round(((-dy / len) * 0.5 + 0.5) * 255);
        d[i + 2] = Math.round(((1 / len) * 0.5 + 0.5) * 255);
        d[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    return new THREE.CanvasTexture(c);
  }

  function makeMatTex(aniso, repX, repY, strength, painter) {
    const S = 128;
    const cCan = document.createElement('canvas'), rCan = document.createElement('canvas');
    cCan.width = cCan.height = rCan.width = rCan.height = S;
    const cImg = cCan.getContext('2d').createImageData(S, S), rImg = rCan.getContext('2d').createImageData(S, S);
    const hData = new Float32Array(S * S);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const idx = y * S + x, p = idx * 4;
      const [r, g, b, rg, h] = painter(x / S, y / S, x, y);
      cImg.data[p] = r; cImg.data[p + 1] = g; cImg.data[p + 2] = b; cImg.data[p + 3] = 255;
      const rv = Math.max(0, Math.min(255, Math.round(rg * 255)));
      rImg.data[p] = rImg.data[p + 1] = rImg.data[p + 2] = rv; rImg.data[p + 3] = 255;
      hData[idx] = h;
    }
    cCan.getContext('2d').putImageData(cImg, 0, 0);
    rCan.getContext('2d').putImageData(rImg, 0, 0);
    const map = setSRGB(new THREE.CanvasTexture(cCan));
    const roughnessMap = new THREE.CanvasTexture(rCan);
    const normalMap = heightToNormal(hData, S, strength);
    [map, roughnessMap, normalMap].forEach(t => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repX, repY); t.anisotropy = aniso; });
    return { map, roughnessMap, normalMap };
  }

  function createPBRLibrary(aniso) {
    // 1. Terrain micro-detail (used with vertex colors for lush Fortnite-style grass/sand/rock blend!)
    const terrainTex = makeMatTex(aniso, 28, 28, 1.8, (u, v) => {
      const n = fbm(u * 10, v * 10, 3), g = fbm(u * 28 + 3, v * 28 + 7, 2);
      const shade = 212 + Math.round((n - 0.5) * 44 + (g - 0.5) * 26);
      return [shade, shade, shade, 0.72 + (1 - n) * 0.22, n * 0.6 + g * 0.4];
    });
    // 2. Wood planks (buildings & Wood builds)
    const wood = makeMatTex(aniso, 1, 1, 2.5, (u, v) => {
      const plank = Math.floor(v * 6), seam = (v * 6) % 1;
      const groove = seam < 0.06 || seam > 0.94 ? 0.35 : 1.0;
      const grain = fbm(u * 6 + plank * 2.3, v * 40, 3);
      const tone = (0.85 + (hash2(plank, 4.1) - 0.5) * 0.22 + (grain - 0.5) * 0.16) * groove;
      return [Math.round(182 * tone), Math.round(132 * tone), Math.round(78 * tone), 0.76 - grain * 0.12, (grain * 0.4 + 0.6) * groove];
    });
    // 3. Masonry brick (buildings & Brick builds)
    const brick = makeMatTex(aniso, 1, 1, 3.0, (u, v) => {
      const row = Math.floor(v * 8), off = (row % 2) * 0.5;
      const bx = (u * 4 + off) % 1, by = (v * 8) % 1;
      const mortar = bx < 0.05 || bx > 0.95 || by < 0.09 || by > 0.91;
      const n = fbm(u * 14, v * 14, 3);
      if (mortar) return [158, 152, 146, 0.92, 0.18];
      const bv = hash2(Math.floor(u * 4 + off), row);
      return [Math.round(168 + bv * 32 + (n - 0.5) * 20), Math.round(92 + bv * 22 + (n - 0.5) * 16), Math.round(78 + bv * 16), 0.80 + (n - 0.5) * 0.12, 0.78 + n * 0.22];
    });
    // 4. Brushed riveted metal (hangars, towers & Metal builds)
    const metal = makeMatTex(aniso, 1, 1, 2.2, (u, v, x, y) => {
      const rib = Math.sin(u * Math.PI * 12) * 0.5 + 0.5;
      const seam = Math.min(u, 1 - u, v, 1 - v) < 0.03 ? 0.45 : 1.0;
      const brush = hash2(y * 0.7, 3.2) * 0.08;
      const c = Math.round((132 + rib * 34 + brush * 120) * seam);
      return [c, c + 8, c + 18, 0.30 + (1 - rib) * 0.18, rib * 0.65 * seam];
    });
    // 5. Roof shingles
    const roof = makeMatTex(aniso, 2, 2, 2.4, (u, v) => {
      const r = Math.floor(v * 8), off = (r % 2) * 0.5;
      const bx = (u * 6 + off) % 1, by = (v * 8) % 1;
      const gap = bx < 0.04 || by < 0.12 ? 0.55 : 1.0;
      const n = fbm(u * 12, v * 12, 2);
      const t = (0.85 + hash2(Math.floor(u * 6 + off), r) * 0.25 + (n - 0.5) * 0.12) * gap;
      return [Math.round(146 * t), Math.round(62 * t), Math.round(52 * t), 0.82, 0.4 + by * 0.5 * gap];
    });
    // 6. Rock / boulder granite
    const rock = makeMatTex(aniso, 2, 2, 3.2, (u, v) => {
      const n = fbm(u * 8, v * 8, 4), c = Math.round(110 + n * 75);
      return [c, c + 2, c + 8, 0.84 - n * 0.18, n];
    });
    // 7. Painted plaster house walls
    const plaster = makeMatTex(aniso, 1, 1, 1.3, (u, v) => {
      const n = fbm(u * 9, v * 9, 3);
      return [Math.round(212 + (n - 0.5) * 28), Math.round(205 + (n - 0.5) * 26), Math.round(190 + (n - 0.5) * 24), 0.86, n * 0.5 + 0.3];
    });
    return { terrainTex, wood, brick, metal, roof, rock, plaster };
  }

  function buildSkyEnvMap(renderer, preset) {
    const pmrem = new THREE.PMREMGenerator(renderer);
    const s = new THREE.Scene();
    s.background = new THREE.Color().setRGB(...preset.horizon);
    const top = new THREE.Mesh(new THREE.BoxGeometry(40, 1, 40), new THREE.MeshBasicMaterial({ color: new THREE.Color(...preset.zenith).multiplyScalar(1.3) }));
    top.position.y = 14; s.add(top);
    const bot = new THREE.Mesh(new THREE.BoxGeometry(40, 1, 40), new THREE.MeshBasicMaterial({ color: 0x3b4e38 }));
    bot.position.y = -12; s.add(bot);
    const sun = new THREE.Mesh(new THREE.SphereGeometry(4, 12, 10), new THREE.MeshBasicMaterial({ color: new THREE.Color(...preset.sun).multiplyScalar(2.4) }));
    sun.position.set(16, 12, -16); s.add(sun);
    const rt = pmrem.fromScene(s, 0.045);
    pmrem.dispose();
    return rt.texture;
  }

  function createSkyDome(radius = 480) {
    const uniforms = {
      uTime: { value: 0 },
      uSunDir: { value: new THREE.Vector3(0.55, 0.42, -0.72).normalize() },
      uZenith: { value: new THREE.Color(...LUT_PRESETS[0].zenith) },
      uHorizon: { value: new THREE.Color(...LUT_PRESETS[0].horizon) },
      uSunColor: { value: new THREE.Color(...LUT_PRESETS[0].sun) }
    };
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 32, 20), new THREE.ShaderMaterial({
      uniforms, side: THREE.BackSide, depthWrite: false, fog: false,
      vertexShader: `varying vec3 vDir; void main(){ vDir=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
      fragmentShader: `varying vec3 vDir; uniform float uTime; uniform vec3 uSunDir; uniform vec3 uZenith; uniform vec3 uHorizon; uniform vec3 uSunColor;
        float hash(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453123); }
        float noise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }
        float fbm(vec2 p){ float v=0.0,a=0.5; for(int i=0;i<4;i++){ v+=a*noise(p); p*=2.05; a*=0.5; } return v; }
        void main(){
          vec3 d = normalize(vDir);
          float h = max(0.0, d.y);
          vec3 sky = mix(uHorizon, uZenith, pow(h, 0.55));
          float mu = max(0.0, dot(d, normalize(uSunDir)));
          float g = 0.78;
          sky += uSunColor * min(2.4, (1.0 - g*g) / pow(max(0.14, 1.0 + g*g - 2.0*g*mu), 1.5)) * 0.14;
          float disc = smoothstep(0.9965, 0.9985, mu);
          sky += uSunColor * disc * 2.2;
          if (d.y > 0.03) {
            vec2 cp = d.xz / (d.y + 0.24) * 1.15 + vec2(uTime * 0.012, uTime * 0.005);
            float cl = fbm(cp * 1.6);
            float cm = smoothstep(0.46, 0.78, cl) * smoothstep(0.03, 0.20, d.y) * smoothstep(0.98, 0.35, d.y);
            vec3 cCol = mix(uHorizon * 1.18, vec3(1.0) * 1.05 + uSunColor * 0.25, 0.45 + mu * 0.45);
            sky = mix(sky, cCol, cm * 0.62);
          }
          if (d.y < 0.0) sky = mix(uHorizon, uZenith * 0.4, min(1.0, -d.y * 3.0));
          gl_FragColor = vec4(sky, 1.0);
        }`
    }));
    mesh.frustumCulled = false;
    return { mesh, uniforms };
  }

  function createOceanPlane(size = 760) {
    const uniforms = {
      uTime: { value: 0 },
      uSunDir: { value: new THREE.Vector3(0.55, 0.42, -0.72).normalize() },
      uShallow: { value: new THREE.Color(0x22b8cf) },
      uDeep: { value: new THREE.Color(0x0b4b7a) },
      uSunColor: { value: new THREE.Color(1.0, 0.95, 0.82) }
    };
    const geo = new THREE.PlaneGeometry(size, size, 48, 48);
    geo.rotateX(-Math.PI * 0.5);
    const mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({
      uniforms, transparent: true,
      vertexShader: `uniform float uTime; varying vec3 vWPos; varying vec2 vUv;
        void main(){
          vec3 p = position;
          p.y += sin(p.x * 0.08 + uTime * 1.4) * 0.22 + cos(p.z * 0.07 + uTime * 1.1) * 0.18;
          vec4 wp = modelMatrix * vec4(p, 1.0); vWPos = wp.xyz; vUv = uv;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }`,
      fragmentShader: `uniform float uTime; uniform vec3 uSunDir; uniform vec3 uShallow; uniform vec3 uDeep; uniform vec3 uSunColor;
        varying vec3 vWPos;
        void main(){
          float r = length(vWPos.xz);
          float w1 = sin(vWPos.x * 0.25 + uTime * 2.1 + cos(vWPos.z * 0.19) * 1.2);
          float w2 = cos(vWPos.z * 0.29 - uTime * 1.7 + sin(vWPos.x * 0.15) * 1.0);
          vec3 n = normalize(vec3((w1 + w2) * 0.08, 1.0, (w2 - w1) * 0.08));
          vec3 v = normalize(cameraPosition - vWPos);
          float fres = pow(1.0 - max(0.0, dot(n, v)), 3.2);
          vec3 base = mix(uShallow, uDeep, smoothstep(75.0, 185.0, r));
          vec3 skyRefl = mix(uShallow * 1.35, vec3(0.68, 0.86, 1.0), 0.55);
          vec3 h = normalize(normalize(uSunDir) + v);
          float spec = pow(max(0.0, dot(n, h)), 96.0) * 1.8;
          float foam = smoothstep(106.0, 128.0, r) * (1.0 - smoothstep(128.0, 142.0, r)) * (0.45 + 0.55 * sin(r * 0.65 - uTime * 2.6)) * 0.35;
          vec3 col = mix(base, skyRefl, fres * 0.72) + uSunColor * spec + vec3(0.92, 0.98, 1.0) * foam;
          gl_FragColor = vec4(col, 0.90);
        }`
    }));
    mesh.position.y = 0.0;
    return { mesh, uniforms };
  }

  function createGPUParticlePool(maxCount = 900) {
    const geo = new THREE.BufferGeometry();
    const o = new Float32Array(maxCount * 3), v = new Float32Array(maxCount * 3), c = new Float32Array(maxCount * 3);
    const b = new Float32Array(maxCount).fill(-100), l = new Float32Array(maxCount).fill(0.5), sz = new Float32Array(maxCount).fill(24);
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
          vec3 p = position + aVel * age + vec3(0.0, -4.5 * age * age, 0.0);
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_PointSize = clamp((aSize * (1.0 - t * 0.5) * uPixelRatio) / max(0.8, -mv.z), 1.5, 34.0);
          vColor = aColor * (1.5 - t * 0.4); vAlpha = (1.0 - t) * (1.0 - t);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `varying vec3 vColor; varying float vAlpha; void main(){ float d=length(gl_PointCoord-0.5); if(d>0.5) discard; gl_FragColor=vec4(vColor,pow(1.0-d*2.0,1.6)*vAlpha); }`
    }));
    points.frustumCulled = false;
    let cur = 0;
    return {
      points, uniforms,
      burst(x, y, z, hex, count = 14, spd = 8, life = 0.55, size = 26) {
        const col = new THREE.Color(hex), now = uniforms.uTime.value;
        for (let i = 0; i < count; i++) {
          const idx = cur; cur = (cur + 1) % maxCount;
          o[idx*3] = x + (Math.random()-0.5)*0.3; o[idx*3+1] = y + (Math.random()-0.5)*0.3; o[idx*3+2] = z + (Math.random()-0.5)*0.3;
          v[idx*3] = (Math.random()-0.5)*spd; v[idx*3+1] = 2.0 + Math.random()*spd*0.65; v[idx*3+2] = (Math.random()-0.5)*spd;
          c[idx*3] = col.r; c[idx*3+1] = col.g; c[idx*3+2] = col.b;
          b[idx] = now; l[idx] = life * (0.6 + Math.random()*0.7); sz[idx] = size * (0.7 + Math.random()*0.6);
        }
        aO.needsUpdate = aV.needsUpdate = aC.needsUpdate = aB.needsUpdate = aL.needsUpdate = aS.needsUpdate = true;
      }
    };
  }

  function createPostPipeline(renderer, width, height, gpuInfo) {
    const mk = (w, h) => new THREE.WebGLRenderTarget(Math.max(16, Math.round(w)), Math.max(16, Math.round(h)), {
      minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, format: THREE.RGBAFormat, depthBuffer: true, stencilBuffer: false
    });
    let sceneRT = mk(width, height), bRT1 = mk(width * 0.35, height * 0.35), bRT2 = mk(width * 0.35, height * 0.35);
    const quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), quadGeo = new THREE.PlaneGeometry(2, 2);

    const brightScene = new THREE.Scene(), brightMat = new THREE.ShaderMaterial({
      uniforms: { tScene: { value: sceneRT.texture }, uThreshold: { value: 0.78 } },
      vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0,1); }`,
      fragmentShader: `varying vec2 vUv; uniform sampler2D tScene; uniform float uThreshold; void main(){ vec3 c=texture2D(tScene,vUv).rgb; float l=max(c.r,max(c.g,c.b))*0.7+dot(c,vec3(0.2126,0.7152,0.0722))*0.3; float s=clamp((l-uThreshold)/0.28,0.0,1.0); gl_FragColor=vec4(c*s*s,1.0); }`,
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
      uExposure: { value: 1.04 }, uBloom: { value: 0.24 }, uMotionBlur: { value: 1.0 },
      uRTEnabled: { value: gpuInfo.rtCapable ? 1.0 : 0.0 }, uRTSteps: { value: gpuInfo.rtSteps || 10 },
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
        vec3 applyRT(vec2 uv, vec3 bc){
          if (uv.y > 0.50) return bc;
          float lum = dot(bc, vec3(0.2126,0.7152,0.0722));
          float blueMask = smoothstep(0.02, 0.16, bc.b - bc.r * 0.8) * smoothstep(0.50, 0.16, uv.y) * smoothstep(0.85, 0.15, lum);
          if (blueMask < 0.02) return bc;
          float my = clamp(1.02 - uv.y, 0.02, 0.98), st = max(4.0, min(14.0, uRTSteps));
          vec3 acc = vec3(0.0); float ws = 0.0;
          for (int i = 0; i < 14; i++) {
            if (float(i) >= st) break;
            float t = float(i) / max(1.0, st - 1.0), w = exp(-t * 1.9);
            acc += texture2D(tScene, vec2(uv.x, clamp(mix(my, 0.55, t * 0.25), 0.02, 0.98))).rgb * w; ws += w;
          }
          float fr = 0.18 + 0.82 * pow(1.0 - clamp((0.50 - uv.y) / 0.50, 0.0, 1.0), 2.2);
          return mix(bc, bc * 0.72 + (acc / max(0.001, ws)) * 0.95, blueMask * fr * 0.58);
        }
        void main(){
          vec2 dir = vUv - vec2(0.5); float rad = length(dir);
          float ba = uMotionBlur * clamp(uSpeed * 0.0026 * smoothstep(0.28, 0.95, rad), 0.0, 0.007);
          vec2 sv = dir * ba + vec2(uTurnVel * 0.003 * uMotionBlur, 0.0);
          vec3 col = vec3(0.0);
          if (uMotionBlur > 0.01 && (ba > 0.0003 || abs(uTurnVel) > 0.06)) {
            for (int i = 0; i < 5; i++) col += texture2D(tScene, clamp(vUv + sv * ((float(i)/4.0) - 0.5) * 2.0, 0.001, 0.999)).rgb;
            col /= 5.0;
          } else col = texture2D(tScene, vUv).rgb;
          if (uRTEnabled > 0.5) col = applyRT(vUv, col);
          col = aces((col + texture2D(tBloom, vUv).rgb * uBloom) * uExposure);
          col = pow(max(vec3(0.0001), max(vec3(0.0), col + uLift * 0.4 * (1.0 - col))), vec3(1.0) / max(vec3(0.2), uGamma)) * uGain;
          col = max(vec3(0.0), (mix(vec3(dot(col, vec3(0.2126,0.7152,0.0722))), col, uSat) - 0.5) * uContrast + 0.5);
          col *= (1.0 - smoothstep(0.56, 1.05, rad) * 0.16);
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

  window.XonoliteBRGFX = { LUT_PRESETS, detectGPU, fbm, hash2, createPBRLibrary, buildSkyEnvMap, createSkyDome, createOceanPlane, createGPUParticlePool, createPostPipeline };
})();
