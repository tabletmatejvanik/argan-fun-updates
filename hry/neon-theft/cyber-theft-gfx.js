(function () {
'use strict';

// CYBER THEFT 3D MEGA REWORK v4 — Blade-Runner City + Procedural PBR +
// Skybridges + Holographic Billboards + Flying Traffic + Soft Volumetric Cones +
// Distant Lit Mega-Skyline + Liquid-Mirror WebGL2 RT-Hybrid + Rayleigh/Mie Sky
// Preserves game.js, verifyTierAccess() PRO gate, weapons & cars

const LUT_PRESETS = [
  { id: 'cyber',  label: 'CYBER',   lift: [0.000, 0.008, 0.022], gamma: [1.02, 1.03, 1.06], gain: [1.04, 1.03, 1.12], sat: 1.16, contrast: 1.07, tint: [0.0, 0.94, 1.0], fogHex: 0x0b1024, skyZenith: [0.012, 0.018, 0.068], skyHorizon: [0.14, 0.06, 0.28], sunColor: [0.88, 0.92, 1.0] },
  { id: 'blade',  label: 'BLADE',   lift: [0.006, 0.012, 0.022], gamma: [1.06, 1.00, 0.94], gain: [1.14, 0.97, 0.86], sat: 1.14, contrast: 1.10, tint: [1.0, 0.44, 0.14], fogHex: 0x1a0e14, skyZenith: [0.018, 0.024, 0.05], skyHorizon: [0.32, 0.11, 0.12], sunColor: [1.0, 0.50, 0.18] },
  { id: 'sunset', label: 'OUTRUN',  lift: [0.016, 0.004, 0.028], gamma: [1.06, 0.96, 1.05], gain: [1.12, 0.92, 1.14], sat: 1.24, contrast: 1.09, tint: [1.0, 0.05, 0.56], fogHex: 0x1d092b, skyZenith: [0.030, 0.012, 0.09], skyHorizon: [0.40, 0.08, 0.28], sunColor: [1.0, 0.34, 0.58] },
  { id: 'matrix', label: 'EMERALD', lift: [0.000, 0.016, 0.008], gamma: [0.94, 1.06, 0.96], gain: [0.90, 1.14, 0.98], sat: 1.14, contrast: 1.08, tint: [0.0, 1.0, 0.52], fogHex: 0x051614, skyZenith: [0.006, 0.024, 0.022], skyHorizon: [0.03, 0.20, 0.15], sunColor: [0.24, 1.0, 0.64] },
];

function detectGPU(gl) {
  let rawRenderer = 'WebGL', vendor = '';
  try {
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    if (dbg) { rawRenderer = String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || rawRenderer); vendor = String(gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL) || ''); }
    else { rawRenderer = String(gl.getParameter(gl.RENDERER) || rawRenderer); }
  } catch (_) {}
  const low = rawRenderer.toLowerCase();
  const isSoftware = /swiftshader|llvmpipe|software|mesa offscreen|basic render driver/.test(low);
  const isNvidia = /nvidia|geforce|rtx|gtx|quadro/.test(low);
  const isIntelArc = /intel.*arc|arc\(tm\)|arc a\d|arc b\d|xe\s*graphics|alchemist|battlemage/.test(low);
  const isAdreno = /adreno/.test(low);
  const isAmd = /amd|radeon|rx\s*\d/.test(low);
  const isApple = /apple\s*m\d|apple\s*gpu|apple\s*a1[4-9]/.test(low);
  let adrenoGen = 0; const am = low.match(/adreno[^\d]*(\d{3,4})/); if (am) adrenoGen = parseInt(am[1], 10) || 0;
  let shortName = 'WebGL', rtCapable = false, tier = 'medium';
  if (isSoftware) { shortName = 'SW'; rtCapable = false; tier = 'low'; }
  else if (isNvidia) { const nm = rawRenderer.match(/(RTX\s*\d{3,4}\s*(?:Ti|SUPER)?|GTX\s*\d{3,4}\s*(?:Ti)?)/i); shortName = nm ? nm[1].replace(/\s+/g, ' ').toUpperCase() : 'NVIDIA'; rtCapable = true; tier = /rtx/i.test(low) ? 'ultra' : 'high'; }
  else if (isIntelArc) { const im = rawRenderer.match(/(Arc\s*[AB]?\d{3,4}\w?)/i); shortName = im ? 'Intel ' + im[1] : 'Intel Arc'; rtCapable = true; tier = /arc/i.test(low) ? 'ultra' : 'high'; }
  else if (isAdreno) { shortName = adrenoGen ? `Adreno ${adrenoGen}` : 'Adreno'; rtCapable = adrenoGen === 0 || adrenoGen >= 640; tier = adrenoGen >= 730 ? 'ultra' : (adrenoGen >= 640 ? 'high' : 'medium'); }
  else if (isAmd) { const rm = rawRenderer.match(/(RX\s*\d{4}\s*(?:XT|XTX)?)/i); shortName = rm ? 'AMD ' + rm[1] : 'AMD Radeon'; rtCapable = true; tier = /rx\s*[6789]\d{3}/i.test(low) ? 'ultra' : 'high'; }
  else if (isApple) { const apm = rawRenderer.match(/(Apple\s*M\d\w*|Apple\s*GPU)/i); shortName = apm ? apm[1] : 'Apple GPU'; rtCapable = true; tier = /m[234]/i.test(low) ? 'ultra' : 'high'; }
  else { shortName = rawRenderer.replace(/ANGLE\s*\(|\)/gi, '').slice(0, 18).trim() || 'GPU'; }
  const hasWebGPU = Boolean(typeof navigator !== 'undefined' && navigator.gpu);
  const maxAniso = (() => { try { const ext = gl.getExtension('EXT_texture_filter_anisotropic'); return ext ? Math.min(8, gl.getParameter(ext.MAX_TEXTURE_MAX_ANISOTROPY_EXT) || 4) : 1; } catch (_) { return 1; } })();
  return { rawRenderer, vendor, shortName, rtCapable, tier, hasWebGPU, isSoftware, maxAniso, rtSteps: tier === 'ultra' ? 18 : (tier === 'high' ? 12 : 8) };
}

function hash2(x, y) { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123; return s - Math.floor(s); }
function smoothNoise(x, y) {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  return hash2(ix, iy) + (hash2(ix + 1, iy) - hash2(ix, iy)) * ux + (hash2(ix, iy + 1) - hash2(ix, iy)) * uy + (hash2(ix, iy) - hash2(ix + 1, iy) - hash2(ix, iy + 1) + hash2(ix + 1, iy + 1)) * ux * uy;
}
function fbm(x, y, oct = 4) { let v = 0, a = 0.5, f = 1; for (let i = 0; i < oct; i++) { v += a * smoothNoise(x * f, y * f); f *= 2.02; a *= 0.5; } return v; }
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

function createSleekTowerPBR(aniso, style) {
  const W = 256, H = 512;
  const cCan = document.createElement('canvas'), eCan = document.createElement('canvas'), rCan = document.createElement('canvas');
  cCan.width = eCan.width = rCan.width = W; cCan.height = eCan.height = rCan.height = H;
  const cCtx = cCan.getContext('2d'), eCtx = eCan.getContext('2d'), rCtx = rCan.getContext('2d');
  const hData = new Float32Array(256 * 256);
  if (style === 'glass') {
    cCtx.fillStyle = '#0f1626'; cCtx.fillRect(0, 0, W, H);
    eCtx.fillStyle = '#000000'; eCtx.fillRect(0, 0, W, H);
    rCtx.fillStyle = '#383838'; rCtx.fillRect(0, 0, W, H);
  } else {
    cCtx.fillStyle = '#1d1a24'; cCtx.fillRect(0, 0, W, H);
    eCtx.fillStyle = '#000000'; eCtx.fillRect(0, 0, W, H);
    rCtx.fillStyle = '#909090'; rCtx.fillRect(0, 0, W, H);
  }
  const floorH = style === 'glass' ? 16 : 24, colW = style === 'glass' ? 16 : 24;
  for (let y = 0; y < H; y += floorH) {
    const floorSeed = hash2(y * 0.17, style === 'glass' ? 3.1 : 7.3);
    const floorLitBias = floorSeed > 0.72 ? 0.58 : (floorSeed > 0.42 ? 0.25 : 0.08);
    cCtx.fillStyle = style === 'glass' ? '#1a2338' : '#2a2430'; cCtx.fillRect(0, y, W, 4);
    rCtx.fillStyle = '#b4b4b4'; rCtx.fillRect(0, y, W, 4);
    for (let x = 0; x < W; x += colW) {
      const rnd = hash2(x * 0.21 + 1.3, y * 0.31 + (style === 'glass' ? 5.1 : 9.7));
      if (rnd < floorLitBias) {
        const t = hash2(x * 0.11, y * 0.09);
        const winCol = style === 'glass'
          ? (t < 0.50 ? '#ffe0a8' : (t < 0.80 ? '#8ae6ff' : (t < 0.94 ? '#63b3ff' : '#ff4d94')))
          : (t < 0.70 ? '#ffcf86' : (t < 0.92 ? '#ffb35c' : '#7ae8ff'));
        const alpha = 0.45 + 0.45 * hash2(x, y);
        const grad = cCtx.createLinearGradient(x + 2, y + 5, x + 2, y + floorH - 2);
        grad.addColorStop(0, winCol); grad.addColorStop(1, '#1e2b42');
        cCtx.globalAlpha = alpha; cCtx.fillStyle = grad; cCtx.fillRect(x + 2, y + 5, colW - 4, floorH - 6);
        eCtx.globalAlpha = alpha * 0.78; eCtx.fillStyle = winCol; eCtx.fillRect(x + 2, y + 5, colW - 4, floorH - 6);
        cCtx.globalAlpha = 1; eCtx.globalAlpha = 1;
      } else {
        cCtx.fillStyle = style === 'glass' ? '#131d32' : '#18141f'; cCtx.fillRect(x + 2, y + 5, colW - 4, floorH - 6);
      }
      cCtx.fillStyle = style === 'glass' ? '#202b44' : '#322b38'; cCtx.fillRect(x, y, 2, floorH);
      rCtx.fillStyle = '#c8c8c8'; rCtx.fillRect(x, y, 2, floorH);
    }
    if (style === 'glass' && (y / floorH) % 9 === 3) {
      const bandCol = floorSeed > 0.5 ? '#00f0ff' : '#ff2a85';
      cCtx.fillStyle = bandCol; cCtx.fillRect(0, y + 1, W, 2);
      eCtx.fillStyle = bandCol; eCtx.fillRect(0, y + 1, W, 2);
    }
  }
  for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
    hData[y * 256 + x] = ((x % colW < 2) || (y % floorH < 4)) ? 0.85 : 0.25;
  }
  const map = new THREE.CanvasTexture(cCan), emMap = new THREE.CanvasTexture(eCan), roughMap = new THREE.CanvasTexture(rCan);
  const normMap = heightToNormal(hData, 256, 2.2);
  if (THREE.SRGBColorSpace) { map.colorSpace = THREE.SRGBColorSpace; emMap.colorSpace = THREE.SRGBColorSpace; }
  [map, emMap, roughMap, normMap].forEach(t => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = aniso; });
  return { map, emissiveMap: emMap, roughnessMap: roughMap, normalMap: normMap };
}

function createLiquidAsphaltPBR(aniso) {
  const size = 256, rCan = document.createElement('canvas'); rCan.width = rCan.height = size;
  const rCtx = rCan.getContext('2d'), rImg = rCtx.createImageData(size, size), d = rImg.data;
  const hData = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x / size, v = y / size;
    const fine = fbm(u * 12, v * 12, 3), pud = fbm(u * 3.5 + 1.4, v * 3.5 + 4.2, 3);
    const pMix = pud > 0.50 ? Math.min(1, (pud - 0.50) * 6.0) : 0;
    const rv = Math.round(Math.max(0.04, Math.min(0.85, (0.46 + fine * 0.20) * (1 - pMix) + 0.05 * pMix)) * 255);
    const i = (y * size + x) * 4; d[i] = d[i + 1] = d[i + 2] = rv; d[i + 3] = 255;
    hData[y * size + x] = (fine * 0.35) * (1 - pMix * 0.88);
  }
  rCtx.putImageData(rImg, 0, 0);
  const roughMap = new THREE.CanvasTexture(rCan), normMap = heightToNormal(hData, size, 1.1);
  [roughMap, normMap].forEach(t => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(14, 14); t.anisotropy = aniso; });
  return { roughnessMap: roughMap, normalMap: normMap };
}

function createHoloBillboardTex(seed) {
  const W = 256, H = 512, c = document.createElement('canvas'); c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  const themes = [
    { bg1: '#051a2e', bg2: '#00f0ff', fg: '#ffffff', acc: '#ff2a85', title: 'ARGAN', sub: 'CORP // 2099' },
    { bg1: '#26061a', bg2: '#ff007f', fg: '#ffe6f2', acc: '#00f0ff', title: 'NEON', sub: 'CYBER DRIVE' },
    { bg1: '#1a1204', bg2: '#ffbe0b', fg: '#fff6d6', acc: '#ff4d2e', title: 'KAIJU', sub: 'RAMEN 24H' },
    { bg1: '#041f18', bg2: '#00ff88', fg: '#e6fff2', acc: '#00d4ff', title: 'SYNTH', sub: 'BIO-AUGMENT' },
  ];
  const th = themes[seed % themes.length];
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, th.bg1); g.addColorStop(0.55, '#0b0e1e'); g.addColorStop(1, th.bg1);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = th.bg2; ctx.lineWidth = 10; ctx.strokeRect(10, 10, W - 20, H - 20);
  ctx.strokeStyle = th.acc; ctx.lineWidth = 8; ctx.beginPath(); ctx.arc(W / 2, 165, 74, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = th.bg2; ctx.globalAlpha = 0.25; ctx.beginPath(); ctx.arc(W / 2, 165, 58, 0, Math.PI * 2); ctx.fill(); ctx.globalAlpha = 1;
  for (let i = 0; i < 8; i++) {
    const bh = 28 + hash2(seed, i) * 70;
    ctx.fillStyle = i % 2 === 0 ? th.bg2 : th.acc; ctx.fillRect(36 + i * 24, 345 - bh, 15, bh);
  }
  ctx.fillStyle = th.fg; ctx.font = 'bold 54px sans-serif'; ctx.textAlign = 'center'; ctx.fillText(th.title, W / 2, 415);
  ctx.fillStyle = th.bg2; ctx.font = 'bold 24px monospace'; ctx.fillText(th.sub, W / 2, 456);
  ctx.fillStyle = 'rgba(0,0,0,0.22)'; for (let y = 0; y < H; y += 6) ctx.fillRect(0, y, W, 2);
  const t = new THREE.CanvasTexture(c); if (THREE.SRGBColorSpace) t.colorSpace = THREE.SRGBColorSpace; return t;
}

function buildCityEnvMap(renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene(); envScene.background = new THREE.Color(0x0c1428);
  [
    { pos: [18, 12, 16], scale: [18, 6, 1], color: 0xffd28a, intensity: 1.25 },
    { pos: [0, 9, -18], scale: [26, 4, 1], color: 0xff2a85, intensity: 1.15 },
    { pos: [-18, 8, 0], scale: [1, 4, 28], color: 0x22e8ff, intensity: 1.20 },
    { pos: [18, 7, -8], scale: [1, 3, 24], color: 0x9b5cff, intensity: 1.05 },
    { pos: [0, 18, 0], scale: [32, 1, 32], color: 0x1e2c6a, intensity: 1.40 },
  ].forEach(p => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(...p.scale), new THREE.MeshBasicMaterial({ color: new THREE.Color(p.color).multiplyScalar(p.intensity) }));
    m.position.set(...p.pos); envScene.add(m);
  });
  const rt = pmrem.fromScene(envScene, 0.036); pmrem.dispose(); return rt.texture;
}

function createAtmosphereSkyDome(radius = 560) {
  const uniforms = {
    uTime: { value: 0 }, uSunDir: { value: new THREE.Vector3(0.55, 0.28, 0.78).normalize() },
    uZenith: { value: new THREE.Color(...LUT_PRESETS[0].skyZenith) }, uHorizon: { value: new THREE.Color(...LUT_PRESETS[0].skyHorizon) },
    uSunColor: { value: new THREE.Color(...LUT_PRESETS[0].sunColor) },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms, side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: `varying vec3 vDir; void main(){ vDir=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
    fragmentShader: `
      varying vec3 vDir; uniform float uTime; uniform vec3 uSunDir; uniform vec3 uZenith; uniform vec3 uHorizon; uniform vec3 uSunColor;
      float hash(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453123); }
      float noise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }
      float fbm(vec2 p){ float v=0.0,a=0.5; for(int i=0;i<4;i++){ v+=a*noise(p); p*=2.04; a*=0.5; } return v; }
      void main(){
        vec3 d=normalize(vDir); float elev=max(0.0,d.y);
        vec3 sky=mix(uZenith,uHorizon,exp(-elev*3.4));
        float mu=max(0.0,dot(d,normalize(uSunDir))), g=0.76;
        float mie=min(2.2,(1.0-g*g)/pow(max(0.14,1.0+g*g-2.0*g*mu),1.5));
        sky+=uSunColor*mie*0.08;
        float sunAng=acos(clamp(mu,-1.0,1.0));
        if(sunAng<0.075 && d.y>0.03) sky=mix(sky,uSunColor*1.15,smoothstep(0.075,0.062,sunAng));
        if(d.y>0.04){
          vec2 cuv=d.xz/(d.y+0.25)*0.55+vec2(uTime*0.010,uTime*0.006);
          float cl=fbm(cuv*2.2), mask=smoothstep(0.45,0.78,cl)*smoothstep(0.04,0.26,d.y)*smoothstep(0.92,0.35,d.y);
          sky+=mix(uHorizon*1.35,uSunColor*0.75,mu*0.5)*mask*0.30;
        }
        if(d.y>0.14){
          float st=hash(floor(d.xz/(d.y+0.08)*165.0));
          if(st>0.994) sky+=vec3(0.78,0.90,1.0)*(0.65+0.35*sin(uTime*2.8+st*420.0))*smoothstep(0.14,0.45,d.y)*0.85;
        }
        sky+=uHorizon*exp(-abs(d.y)*12.0)*0.48;
        gl_FragColor=vec4(sky,1.0);
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 32, 20), mat);
  mesh.frustumCulled = false; mesh.name = '__ct_skydome'; return { mesh, uniforms };
}

function createGPURainSystem(count = 1600) {
  const geo = new THREE.BufferGeometry();
  const seeds = new Float32Array(count * 3), colors = new Float32Array(count * 3);
  const pal = [[0.0, 0.92, 1.0], [1.0, 0.12, 0.62], [0.75, 0.86, 1.0]];
  for (let i = 0; i < count; i++) {
    seeds[i*3]=(Math.random()-0.5)*100; seeds[i*3+1]=Math.random()*38; seeds[i*3+2]=(Math.random()-0.5)*100;
    const c = pal[i % pal.length]; colors[i*3]=c[0]; colors[i*3+1]=c[1]; colors[i*3+2]=c[2];
  }
  geo.setAttribute('position', new THREE.BufferAttribute(seeds, 3));
  geo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
  const uniforms = { uTime: { value: 0 }, uCenter: { value: new THREE.Vector3() }, uPixelRatio: { value: 1 } };
  const mat = new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `attribute vec3 aColor; varying vec3 vColor; varying float vAlpha; uniform float uTime; uniform vec3 uCenter; uniform float uPixelRatio;
      void main(){ vec3 p=position; p.x=uCenter.x+mod(p.x-uCenter.x+50.0,100.0)-50.0; p.z=uCenter.z+mod(p.z-uCenter.z+50.0,100.0)-50.0; p.y=mod(p.y-uTime*13.0,38.0);
        vec4 mv=modelViewMatrix*vec4(p,1.0); float dist=max(1.0,-mv.z); gl_PointSize=clamp((18.0*uPixelRatio)/dist,1.2,7.5);
        vColor=aColor; vAlpha=smoothstep(54.0,9.0,dist)*0.36; gl_Position=projectionMatrix*mv; }`,
    fragmentShader: `varying vec3 vColor; varying float vAlpha;
      void main(){ vec2 uv=gl_PointCoord-0.5; uv.x*=2.2; float d=length(uv); if(d>0.5) discard; gl_FragColor=vec4(vColor*1.3,pow(1.0-d*2.0,1.8)*vAlpha); }`,
  });
  const points = new THREE.Points(geo, mat); points.frustumCulled = false; points.name = '__ct_rain'; return { points, uniforms };
}

function createGPUBurstPool(maxCount = 512) {
  const geo = new THREE.BufferGeometry();
  const origin = new Float32Array(maxCount*3), vel = new Float32Array(maxCount*3), col = new Float32Array(maxCount*3);
  const birth = new Float32Array(maxCount).fill(-100), life = new Float32Array(maxCount).fill(0.5);
  const aO = new THREE.BufferAttribute(origin,3), aV = new THREE.BufferAttribute(vel,3), aC = new THREE.BufferAttribute(col,3);
  const aB = new THREE.BufferAttribute(birth,1), aL = new THREE.BufferAttribute(life,1);
  geo.setAttribute('position',aO); geo.setAttribute('aVel',aV); geo.setAttribute('aColor',aC); geo.setAttribute('aBirth',aB); geo.setAttribute('aLife',aL);
  const uniforms = { uTime: { value: 0 }, uPixelRatio: { value: 1 } };
  const mat = new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `attribute vec3 aVel; attribute vec3 aColor; attribute float aBirth; attribute float aLife; varying vec3 vColor; varying float vAlpha; uniform float uTime; uniform float uPixelRatio;
      void main(){ float age=uTime-aBirth; if(age<0.0||age>aLife){ gl_Position=vec4(2,2,2,1); gl_PointSize=0.0; vAlpha=0.0; vColor=aColor; return; }
        float t=age/aLife; vec3 p=position+aVel*age+vec3(0,-9.0*age*age,0); if(p.y<0.1) p.y=0.1;
        vec4 mv=modelViewMatrix*vec4(p,1.0); gl_PointSize=clamp((42.0*(1.0-t*0.65)*uPixelRatio)/max(1.0,-mv.z),1.8,28.0);
        vColor=aColor*(1.8-t*0.6); vAlpha=(1.0-t)*(1.0-t); gl_Position=projectionMatrix*mv; }`,
    fragmentShader: `varying vec3 vColor; varying float vAlpha; void main(){ float d=length(gl_PointCoord-0.5); if(d>0.5) discard; gl_FragColor=vec4(vColor,pow(1.0-d*2.0,1.6)*vAlpha); }`,
  });
  const points = new THREE.Points(geo, mat); points.frustumCulled = false; points.name = '__ct_bursts';
  let cursor = 0;
  function spawn(x, y, z, hexCol, count = 8) {
    const c = new THREE.Color(hexCol), now = uniforms.uTime.value, n = Math.min(count, 48);
    for (let i = 0; i < n; i++) {
      const idx = cursor; cursor = (cursor + 1) % maxCount;
      origin[idx*3]=x+(Math.random()-0.5)*0.3; origin[idx*3+1]=y+(Math.random()-0.5)*0.2; origin[idx*3+2]=z+(Math.random()-0.5)*0.3;
      vel[idx*3]=(Math.random()-0.5)*14; vel[idx*3+1]=2.5+Math.random()*9.5; vel[idx*3+2]=(Math.random()-0.5)*14;
      col[idx*3]=c.r; col[idx*3+1]=c.g; col[idx*3+2]=c.b; birth[idx]=now; life[idx]=0.4+Math.random()*0.4;
    }
    aO.needsUpdate = aV.needsUpdate = aC.needsUpdate = aB.needsUpdate = aL.needsUpdate = true;
  }
  return { points, uniforms, spawn };
}

function rebuildCyberCity(scene, aniso) {
  const glassTex = createSleekTowerPBR(aniso, 'glass');
  const brickTex = createSleekTowerPBR(aniso, 'brick');
  const roadTex = createLiquidAsphaltPBR(aniso);
  const holoTexList = [0, 1, 2, 3].map(i => createHoloBillboardTex(i));
  const buildings = [], ramps = [], lamps = [];
  let roadMesh = null, oldSun = null;
  scene.traverse(obj => {
    if (!obj.isMesh || !obj.geometry || !obj.geometry.parameters) return;
    const p = obj.geometry.parameters, t = obj.geometry.type;
    if (t === 'PlaneGeometry' && p.width >= 800 && p.width <= 900) roadMesh = obj;
    else if (t === 'SphereGeometry' && Math.abs((p.radius || 0) - 22) < 1) oldSun = obj;
    else if (t === 'BoxGeometry' && p.width >= 23 && p.width <= 29 && p.depth >= 23 && p.depth <= 29 && p.height >= 20) buildings.push({ mesh: obj, x: obj.position.x, z: obj.position.z, w: p.width, d: p.depth, h: p.height });
    else if (t === 'BoxGeometry' && Math.abs(p.width - 5.2) < 0.15 && Math.abs(p.depth - 9.5) < 0.15) ramps.push({ x: obj.position.x, z: obj.position.z, yaw: obj.rotation.y });
    else if (t === 'BoxGeometry' && Math.abs(p.width - 1.2) < 0.05 && Math.abs(p.height - 0.18) < 0.05) lamps.push(obj);
  });
  if (oldSun) oldSun.visible = false;
  if (roadMesh && roadMesh.material) {
    roadMesh.material.roughnessMap = roadTex.roughnessMap; roadMesh.material.normalMap = roadTex.normalMap;
    roadMesh.material.normalScale.set(0.32, 0.32); roadMesh.material.roughness = 0.85; roadMesh.material.metalness = 0.24;
    roadMesh.material.envMapIntensity = 0.38; roadMesh.material.color.setHex(0xb4c2d8); roadMesh.material.needsUpdate = true;
  }
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x161c2e, roughness: 0.72, metalness: 0.35 });
  const glassWallMats = [0x9fb8d8, 0xc0d0ea, 0x8eaac8].map(hex => new THREE.MeshStandardMaterial({
    color: hex, map: glassTex.map, emissiveMap: glassTex.emissiveMap, emissive: new THREE.Color(0xffffff), emissiveIntensity: 0.92,
    roughnessMap: glassTex.roughnessMap, normalMap: glassTex.normalMap, normalScale: new THREE.Vector2(0.7, 0.7),
    metalness: 0.62, roughness: 0.36, envMapIntensity: 1.05,
  }));
  const brickWallMats = [0xc2a8a4, 0xb8b2c4].map(hex => new THREE.MeshStandardMaterial({
    color: hex, map: brickTex.map, emissiveMap: brickTex.emissiveMap, emissive: new THREE.Color(0xffdfa8), emissiveIntensity: 0.72,
    roughnessMap: brickTex.roughnessMap, normalMap: brickTex.normalMap, normalScale: new THREE.Vector2(0.9, 0.9),
    metalness: 0.24, roughness: 0.72, envMapIntensity: 0.75,
  }));
  const enhGroup = new THREE.Group(); enhGroup.name = '__ct_mega_city';
  const darkSteelMat = new THREE.MeshStandardMaterial({ color: 0x121828, roughness: 0.34, metalness: 0.84 });
  const cyanMat = new THREE.MeshBasicMaterial({ color: 0x00f0ff });
  const pinkMat = new THREE.MeshBasicMaterial({ color: 0xff1c8a });
  const amberMat = new THREE.MeshBasicMaterial({ color: 0xffc857 });
  const greenMat = new THREE.MeshBasicMaterial({ color: 0x00ff99 });
  const holoMats = holoTexList.map(t => new THREE.MeshBasicMaterial({ map: t, side: THREE.DoubleSide }));
  const ribGeo = new THREE.BoxGeometry(1.15, 1.0, 1.15), canopyGeo = new THREE.BoxGeometry(1.0, 0.45, 3.2);
  const hvacGeo = new THREE.BoxGeometry(6.2, 2.4, 4.8), spireGeo = new THREE.CylinderGeometry(0.10, 0.36, 13.0, 6);
  const beaconGeo = new THREE.SphereGeometry(0.62, 8, 6), holoGeo = new THREE.PlaneGeometry(8.5, 17.0);
  const beacons = [];
  for (let i = 0; i < buildings.length; i++) {
    const b = buildings[i], isGlass = (i % 3 !== 0);
    const wMat = isGlass ? glassWallMats[i % glassWallMats.length] : brickWallMats[i % brickWallMats.length];
    b.mesh.material = [wMat, wMat, roofMat, roofMat, wMat, wMat];
    const rx = b.w * 0.5 + 0.1, rz = b.d * 0.5 + 0.1;
    if (i % 2 === 0) {
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        const rib = new THREE.Mesh(ribGeo, darkSteelMat); rib.scale.y = b.h; rib.position.set(b.x + sx * rx, b.h * 0.5 + 0.35, b.z + sz * rz); enhGroup.add(rib);
      }
    }
    const awnMat = i % 3 === 0 ? pinkMat : (i % 2 === 0 ? cyanMat : amberMat);
    const canopy = new THREE.Mesh(canopyGeo, darkSteelMat); canopy.scale.x = b.w + 1.2; canopy.position.set(b.x, 4.8, b.z + b.d * 0.5 + 1.2);
    const cStrip = new THREE.Mesh(new THREE.BoxGeometry(b.w + 1.2, 0.22, 0.28), awnMat); cStrip.position.set(b.x, 4.55, b.z + b.d * 0.5 + 2.7);
    enhGroup.add(canopy, cStrip);
    const roofY = b.h + 0.7;
    const ac = new THREE.Mesh(hvacGeo, darkSteelMat); ac.position.set(b.x + (i % 2 === 0 ? 1 : -1) * b.w * 0.18, roofY + 1.2, b.z - b.d * 0.15); enhGroup.add(ac);
    if (b.h >= 30 && i % 2 === 0) {
      const crown = new THREE.Mesh(new THREE.BoxGeometry(b.w * 0.74, 3.6, b.d * 0.74), darkSteelMat); crown.position.set(b.x, roofY + 1.8, b.z);
      const cBand = new THREE.Mesh(new THREE.BoxGeometry(b.w * 0.76, 0.42, b.d * 0.76), i % 4 === 0 ? cyanMat : pinkMat); cBand.position.set(b.x, roofY + 3.4, b.z);
      const spire = new THREE.Mesh(spireGeo, darkSteelMat); spire.position.set(b.x, roofY + 9.5, b.z);
      const bm = new THREE.MeshBasicMaterial({ color: i % 4 === 0 ? 0xff1144 : 0x00f0ff });
      const beacon = new THREE.Mesh(beaconGeo, bm); beacon.position.set(b.x, roofY + 16.2, b.z);
      enhGroup.add(crown, cBand, spire, beacon); beacons.push({ mat: bm, phase: i * 0.75, isRed: i % 4 === 0 });
    }
    if (i % 3 === 1 && b.h >= 24) {
      const side = i % 2 === 0 ? 1 : -1;
      const bb = new THREE.Mesh(holoGeo, holoMats[i % holoMats.length]);
      bb.position.set(b.x + side * (b.w * 0.5 + 1.35), 14 + (i % 4) * 2.5, b.z + b.d * 0.1);
      bb.rotation.y = side > 0 ? Math.PI * 0.5 : -Math.PI * 0.5; enhGroup.add(bb);
    }
  }
  const BLOCK = 52, GRID = 16;
  for (let gx = 2; gx < GRID - 2; gx += 3) for (let gz = 2; gz < GRID - 2; gz += 3) {
    const cx = gx * BLOCK, cz = gz * BLOCK - 14, accent = (gx + gz) % 2 === 0 ? cyanMat : pinkMat;
    const pL = new THREE.Mesh(new THREE.BoxGeometry(1.0, 12.5, 1.2), darkSteelMat); pL.position.set(cx - 9.4, 6.25, cz);
    const pR = new THREE.Mesh(new THREE.BoxGeometry(1.0, 12.5, 1.2), darkSteelMat); pR.position.set(cx + 9.4, 6.25, cz);
    const beam = new THREE.Mesh(new THREE.BoxGeometry(20.0, 1.25, 1.5), darkSteelMat); beam.position.set(cx, 12.3, cz);
    const sF = new THREE.Mesh(new THREE.BoxGeometry(18.6, 0.30, 0.38), accent); sF.position.set(cx, 11.55, cz + 0.65);
    const sB = new THREE.Mesh(new THREE.BoxGeometry(18.6, 0.30, 0.38), accent); sB.position.set(cx, 11.55, cz - 0.65);
    enhGroup.add(pL, pR, beam, sF, sB);
    if ((gx + gz) % 2 === 0) {
      const br = new THREE.Mesh(new THREE.BoxGeometry(36.0, 3.2, 4.4), darkSteelMat); br.position.set(cx, 23.0, cz + 20.0);
      const brGlass = new THREE.Mesh(new THREE.BoxGeometry(35.6, 1.4, 4.55), cyanMat); brGlass.position.set(cx, 23.0, cz + 20.0);
      enhGroup.add(br, brGlass);
    }
  }
  const coneGeo = new THREE.ConeGeometry(2.75, 6.2, 24, 1, true);
  const coneMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.FrontSide,
    vertexShader: `varying vec2 vUv; varying vec3 vN; varying vec3 vV; void main(){ vUv=uv; vN=normalize(normalMatrix*normal); vec4 mv=modelViewMatrix*vec4(position,1.0); vV=normalize(-mv.xyz); gl_Position=projectionMatrix*mv; }`,
    fragmentShader: `varying vec2 vUv; varying vec3 vN; varying vec3 vV;
      void main(){
        float vert = smoothstep(0.08, 0.84, vUv.y) * smoothstep(1.0, 0.86, vUv.y);
        float ndotv = clamp(abs(dot(normalize(vN), normalize(vV))), 0.0, 1.0);
        float edge = pow(ndotv, 2.8);
        float core = mix(0.45, 1.0, vUv.y);
        gl_FragColor = vec4(1.0, 0.78, 0.44, vert * edge * core * 0.13);
      }`,
  });
  for (let i = 0; i < Math.min(lamps.length, 90); i += 2) {
    const l = lamps[i], cone = new THREE.Mesh(coneGeo, coneMat); cone.position.set(l.position.x, l.position.y - 3.1, l.position.z); enhGroup.add(cone);
  }
  const ringGeo = new THREE.TorusGeometry(4.6, 0.20, 8, 28);
  for (const r of ramps) {
    const h1 = new THREE.Mesh(ringGeo, greenMat); h1.position.set(r.x, 4.5, r.z); h1.rotation.y = r.yaw;
    const h2 = new THREE.Mesh(ringGeo, cyanMat); h2.position.set(r.x, 5.2, r.z); h2.rotation.y = r.yaw; h2.scale.setScalar(0.84);
    enhGroup.add(h1, h2);
  }
  const spinners = [], hullGeo = new THREE.BoxGeometry(2.2, 0.85, 5.0), trailGeo = new THREE.BoxGeometry(0.18, 0.14, 14.0);
  const headMat = new THREE.MeshBasicMaterial({ color: 0xccf8ff }), tailMat = new THREE.MeshBasicMaterial({ color: 0xff1155 });
  for (let i = 0; i < 36; i++) {
    const sg = new THREE.Group();
    const hull = new THREE.Mesh(hullGeo, darkSteelMat);
    const hl = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.22, 0.22), headMat); hl.position.set(0, 0, 2.5);
    const tL = new THREE.Mesh(trailGeo, tailMat); tL.position.set(-0.75, 0, -9.2);
    const tR = new THREE.Mesh(trailGeo, tailMat); tR.position.set(0.75, 0, -9.2);
    sg.add(hull, hl, tL, tR);
    const axis = i % 2 === 0 ? 'x' : 'z', lane = 120 + (i % 6) * 105, alt = 34 + (i % 5) * 12, dir = (i % 4 < 2) ? 1 : -1, spd = 28 + (i % 7) * 9;
    if (axis === 'x') { sg.rotation.y = dir > 0 ? Math.PI * 0.5 : -Math.PI * 0.5; sg.position.set((i * 73) % 800, alt, lane); }
    else { sg.rotation.y = dir > 0 ? 0 : Math.PI; sg.position.set(lane, alt, (i * 97) % 800); }
    enhGroup.add(sg); spinners.push({ g: sg, axis, dir, spd });
  }
  const megaMat = new THREE.MeshStandardMaterial({
    color: 0x263252, map: glassTex.map, emissiveMap: glassTex.emissiveMap, emissive: new THREE.Color(0x9fb8ff), emissiveIntensity: 0.28,
    roughness: 0.82, metalness: 0.2,
  });
  for (let i = 0; i < 28; i++) {
    const ang = (i / 28) * Math.PI * 2, rad = 520 + (i % 3) * 45, h = 110 + hash2(i, 4.1) * 180, w = 36 + hash2(i, 9.2) * 40;
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, w), megaMat);
    m.position.set(416 + Math.cos(ang) * rad, h * 0.5 - 10, 416 + Math.sin(ang) * rad); enhGroup.add(m);
  }
  const beamGeo = new THREE.ConeGeometry(28, 360, 12, 1, true);
  const beamMat = new THREE.MeshBasicMaterial({ color: 0x00eaff, transparent: true, opacity: 0.04, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
  const searchlights = [];
  [[220, 220], [600, 220], [220, 600], [600, 600]].forEach(([sx, sz], i) => {
    const pivot = new THREE.Group(); pivot.position.set(sx, 10, sz);
    const cone = new THREE.Mesh(beamGeo, beamMat); cone.position.y = 180; cone.rotation.x = Math.PI;
    pivot.add(cone); enhGroup.add(pivot); searchlights.push({ pivot, phase: i * 1.57 });
  });
  scene.add(enhGroup);
  return {
    buildingsCount: buildings.length, rampsCount: ramps.length, hasRoad: Boolean(roadMesh),
    update(t, dt) {
      for (let i = 0; i < beacons.length; i++) {
        const b = beacons[i], on = Math.sin(t * 3.8 + b.phase) > 0.2;
        if (b.isRed) b.mat.color.setHex(on ? 0xff1144 : 0x330511); else b.mat.color.setHex(on ? 0x00f0ff : 0x053344);
      }
      for (let i = 0; i < spinners.length; i++) {
        const s = spinners[i];
        if (s.axis === 'x') { s.g.position.x += s.dir * s.spd * dt; if (s.g.position.x > 880) s.g.position.x = -60; if (s.g.position.x < -60) s.g.position.x = 880; }
        else { s.g.position.z += s.dir * s.spd * dt; if (s.g.position.z > 880) s.g.position.z = -60; if (s.g.position.z < -60) s.g.position.z = 880; }
      }
      for (let i = 0; i < searchlights.length; i++) {
        const sl = searchlights[i]; sl.pivot.rotation.z = Math.sin(t * 0.42 + sl.phase) * 0.38; sl.pivot.rotation.x = Math.cos(t * 0.31 + sl.phase) * 0.30;
      }
    },
  };
}

function createPostPipeline(renderer, width, height, gpuInfo) {
  const makeRT = (w, h) => new THREE.WebGLRenderTarget(Math.max(16, Math.round(w)), Math.max(16, Math.round(h)), {
    minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, format: THREE.RGBAFormat, depthBuffer: true, stencilBuffer: false,
  });
  let sceneRT = makeRT(width, height), bloomRT1 = makeRT(width * 0.4, height * 0.4), bloomRT2 = makeRT(width * 0.4, height * 0.4);
  const quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), quadGeo = new THREE.PlaneGeometry(2, 2);
  const brightScene = new THREE.Scene();
  const brightMat = new THREE.ShaderMaterial({
    uniforms: { tScene: { value: sceneRT.texture }, uThreshold: { value: 0.72 } },
    vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0,1); }`,
    fragmentShader: `varying vec2 vUv; uniform sampler2D tScene; uniform float uThreshold;
      void main(){ vec3 c=texture2D(tScene,vUv).rgb; float peak=max(c.r,max(c.g,c.b)), lum=dot(c,vec3(0.2126,0.7152,0.0722));
        float soft=clamp((peak*0.72+lum*0.28-uThreshold)/0.26,0.0,1.0); gl_FragColor=vec4(c*soft*soft,1.0); }`,
    depthTest: false, depthWrite: false,
  });
  brightScene.add(new THREE.Mesh(quadGeo, brightMat));
  const blurScene = new THREE.Scene();
  const blurMat = new THREE.ShaderMaterial({
    uniforms: { tInput: { value: bloomRT1.texture }, uDir: { value: new THREE.Vector2(1 / Math.max(1, bloomRT1.width), 0) } },
    vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0,1); }`,
    fragmentShader: `varying vec2 vUv; uniform sampler2D tInput; uniform vec2 uDir;
      void main(){ vec3 s=texture2D(tInput,vUv).rgb*0.227027;
        s+=texture2D(tInput,vUv+uDir*1.384615).rgb*0.316216; s+=texture2D(tInput,vUv-uDir*1.384615).rgb*0.316216;
        s+=texture2D(tInput,vUv+uDir*3.230769).rgb*0.070270; s+=texture2D(tInput,vUv-uDir*3.230769).rgb*0.070270;
        gl_FragColor=vec4(s,1.0); }`,
    depthTest: false, depthWrite: false,
  });
  blurScene.add(new THREE.Mesh(quadGeo, blurMat));
  const compScene = new THREE.Scene();
  const compUniforms = {
    tScene: { value: sceneRT.texture }, tBloom: { value: bloomRT1.texture },
    uTime: { value: 0 }, uSpeed: { value: 0 }, uTurnVel: { value: 0 },
    uExposure: { value: 1.28 }, uBloomStrength: { value: 0.46 },
    uMotionBlur: { value: 1.0 }, uRTEnabled: { value: gpuInfo.rtCapable ? 1.0 : 0.0 },
    uRTSteps: { value: gpuInfo.rtSteps || 12 }, uPlayerUV: { value: new THREE.Vector2(0.5, 0.42) },
    uResolution: { value: new THREE.Vector2(width, height) },
    uLift: { value: new THREE.Vector3(...LUT_PRESETS[0].lift) }, uGamma: { value: new THREE.Vector3(...LUT_PRESETS[0].gamma) },
    uGain: { value: new THREE.Vector3(...LUT_PRESETS[0].gain) }, uSat: { value: LUT_PRESETS[0].sat }, uContrast: { value: LUT_PRESETS[0].contrast },
  };
  const compMat = new THREE.ShaderMaterial({
    uniforms: compUniforms,
    vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0,1); }`,
    fragmentShader: `
      varying vec2 vUv; uniform sampler2D tScene; uniform sampler2D tBloom;
      uniform float uTime; uniform float uSpeed; uniform float uTurnVel;
      uniform float uExposure; uniform float uBloomStrength; uniform float uMotionBlur; uniform float uRTEnabled; uniform float uRTSteps;
      uniform vec2 uPlayerUV; uniform vec2 uResolution; uniform vec3 uLift; uniform vec3 uGamma; uniform vec3 uGain; uniform float uSat; uniform float uContrast;
      float hash(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
      vec3 aces(vec3 x){ return clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14),0.0,1.0); }
      vec3 traceStreetRT(vec2 uv, vec3 baseCol){
        if(uv.y>0.56) return baseCol;
        float streetMask=smoothstep(0.56,0.28,uv.y), lum=dot(baseCol,vec3(0.2126,0.7152,0.0722));
        float asphaltMask=smoothstep(0.36,0.03,lum), pud=sin(uv.x*11.0+cos(uv.y*9.0-uTime*0.45)*1.1)*0.5+0.5;
        float wet=streetMask*asphaltMask*mix(0.45,1.0,smoothstep(0.25,0.78,pud)); if(wet<0.01) return baseCol;
        float mirrorY=clamp(1.08-uv.y,0.02,0.98), wave=sin(uv.y*78.0+uTime*3.0)*0.00045, steps=max(4.0,min(18.0,uRTSteps));
        vec3 acc=vec3(0.0); float wSum=0.0;
        for(int i=0;i<18;i++){ if(float(i)>=steps) break; float t=float(i)/max(1.0,steps-1.0);
          vec3 s=texture2D(tScene,vec2(clamp(uv.x+wave,0.01,0.99),clamp(mix(mirrorY,0.60,t*0.24)+wave,0.02,0.98))).rgb;
          float w=exp(-t*2.1); acc+=s*w; wSum+=w; }
        vec3 refl=acc/max(0.001,wSum);
        float fresnel=0.20+0.80*pow(1.0-clamp((0.56-uv.y)/0.56,0.0,1.0),2.0);
        vec3 outCol=mix(baseCol,baseCol*0.72+refl*1.04,wet*fresnel*0.72);
        return outCol*mix(0.76,1.0,smoothstep(0.015,0.09,length((uv-uPlayerUV)*vec2(1.5,2.8))));
      }
      void main(){
        vec2 dir=vUv-vec2(0.5,0.48); float radial=length(dir);
        float blurAmt=uMotionBlur*clamp((uSpeed*0.0038)*smoothstep(0.26,0.92,radial),0.0,0.011);
        vec2 stepVec=dir*blurAmt+vec2(uTurnVel*0.0045*uMotionBlur,0.0);
        float ca=(0.0005+uSpeed*0.0007)*smoothstep(0.28,0.94,radial);
        vec3 col=vec3(0.0);
        if(uMotionBlur>0.01 && (blurAmt>0.0003||abs(uTurnVel)>0.06)){
          for(int i=0;i<6;i++){ float fi=(float(i)/5.0)-0.5; vec2 suv=clamp(vUv+stepVec*fi*2.0,0.001,0.999);
            if(i==0||i==5){ col.r+=texture2D(tScene,clamp(suv+dir*ca,0.001,0.999)).r; col.g+=texture2D(tScene,suv).g; col.b+=texture2D(tScene,clamp(suv-dir*ca,0.001,0.999)).b; }
            else col+=texture2D(tScene,suv).rgb; }
          col/=6.0;
        } else { col.r=texture2D(tScene,clamp(vUv+dir*ca,0.001,0.999)).r; col.g=texture2D(tScene,vUv).g; col.b=texture2D(tScene,clamp(vUv-dir*ca,0.001,0.999)).b; }
        if(uRTEnabled>0.5) col=traceStreetRT(vUv,col);
        col+=texture2D(tBloom,vUv).rgb*uBloomStrength; col=aces(col*uExposure);
        col=max(vec3(0.0),col+uLift*0.45*(1.0-col)); col=pow(max(vec3(0.0001),col),vec3(1.0)/max(vec3(0.2),uGamma)); col*=uGain;
        float luma=dot(col,vec3(0.2126,0.7152,0.0722)); col=mix(vec3(luma),col,uSat); col=max(vec3(0.0),(col-0.5)*uContrast+0.5);
        col*=(1.0-smoothstep(0.50,1.02,radial)*0.26);
        col=clamp(col+(hash(vUv*uResolution+fract(uTime*11.3))-0.5)*0.002,0.0,1.0);
        col=pow(col,vec3(1.0/2.2)); gl_FragColor=vec4(col,1.0);
      }`,
    depthTest: false, depthWrite: false,
  });
  compScene.add(new THREE.Mesh(quadGeo, compMat));
  function resize(w, h) {
    sceneRT.dispose(); bloomRT1.dispose(); bloomRT2.dispose();
    sceneRT = makeRT(w, h); bloomRT1 = makeRT(w * 0.4, h * 0.4); bloomRT2 = makeRT(w * 0.4, h * 0.4);
    brightMat.uniforms.tScene.value = sceneRT.texture; compUniforms.tScene.value = sceneRT.texture; compUniforms.tBloom.value = bloomRT1.texture; compUniforms.uResolution.value.set(w, h);
  }
  function render(origRender, scene, camera) {
    renderer.setRenderTarget(sceneRT); renderer.clear(); origRender.call(renderer, scene, camera);
    renderer.setRenderTarget(bloomRT1); origRender.call(renderer, brightScene, quadCam);
    blurMat.uniforms.tInput.value = bloomRT1.texture; blurMat.uniforms.uDir.value.set(1.5/Math.max(1,bloomRT1.width), 0);
    renderer.setRenderTarget(bloomRT2); origRender.call(renderer, blurScene, quadCam);
    blurMat.uniforms.tInput.value = bloomRT2.texture; blurMat.uniforms.uDir.value.set(0, 1.5/Math.max(1,bloomRT1.height));
    renderer.setRenderTarget(bloomRT1); origRender.call(renderer, blurScene, quadCam);
    blurMat.uniforms.tInput.value = bloomRT1.texture; blurMat.uniforms.uDir.value.set(2.4/Math.max(1,bloomRT1.width), 0);
    renderer.setRenderTarget(bloomRT2); origRender.call(renderer, blurScene, quadCam);
    blurMat.uniforms.tInput.value = bloomRT2.texture; blurMat.uniforms.uDir.value.set(0, 2.4/Math.max(1,bloomRT1.height));
    renderer.setRenderTarget(bloomRT1); origRender.call(renderer, blurScene, quadCam);
    renderer.setRenderTarget(null); origRender.call(renderer, compScene, quadCam);
  }
  function applyPreset(p) {
    compUniforms.uLift.value.set(...p.lift); compUniforms.uGamma.value.set(...p.gamma);
    compUniforms.uGain.value.set(...p.gain); compUniforms.uSat.value = p.sat; compUniforms.uContrast.value = p.contrast;
  }
  return { render, resize, uniforms: compUniforms, applyPreset };
}

if (window.THREE && window.THREE.WebGLRenderer) {
  const OrigWebGLRenderer = window.THREE.WebGLRenderer;
  function WrappedWebGLRenderer(...ctorArgs) {
    const inst = new OrigWebGLRenderer(...ctorArgs), origRender = inst.render.bind(inst);
    let state = null;
    inst.render = function (scene, camera) {
      if (!scene || !camera || !scene.isScene || inst.getRenderTarget() !== null) return origRender(scene, camera);
      if (!state) {
        const gl = inst.getContext(), gpuInfo = detectGPU(gl);
        scene.environment = buildCityEnvMap(inst);
        camera.far = 1100; camera.updateProjectionMatrix();
        const sky = createAtmosphereSkyDome(560); scene.add(sky.mesh);
        const rain = createGPURainSystem(gpuInfo.tier === 'low' ? 900 : 1600); scene.add(rain.points);
        const bursts = createGPUBurstPool(512); scene.add(bursts.points);
        const city = rebuildCyberCity(scene, gpuInfo.maxAniso);
        const post = createPostPipeline(inst, gl.drawingBufferWidth || 900, gl.drawingBufferHeight || 500, gpuInfo);
        let rtMode = 'auto', motionBlurOn = true, lutIdx = 0;
        const rtBtn = document.getElementById('gfx-rt-btn'), blurBtn = document.getElementById('gfx-blur-btn');
        const lutBtn = document.getElementById('gfx-lut-btn'), gpuPill = document.getElementById('gfx-gpu-pill');
        const qualSel = document.getElementById('gfx-quality');
        const isRTOn = () => {
          const q = qualSel ? qualSel.value : 'normal';
          if (q === 'pixelated') return false; if (q === 'rt' || q === 'ptt') return true;
          if (rtMode === 'on') return true; if (rtMode === 'off') return false;
          return Boolean(gpuInfo.rtCapable);
        };
        function syncControls() {
          const rtOn = isRTOn(), lut = LUT_PRESETS[lutIdx], q = qualSel ? qualSel.value : 'normal';
          post.applyPreset(lut); post.uniforms.uRTEnabled.value = rtOn ? 1.0 : 0.0; post.uniforms.uMotionBlur.value = motionBlurOn ? 1.0 : 0.0;
          post.uniforms.uExposure.value = q === 'ptt' ? 1.40 : (q === 'rt' ? 1.32 : 1.26);
          post.uniforms.uRTSteps.value = q === 'ptt' ? 18 : (gpuInfo.rtSteps || 12);
          sky.uniforms.uZenith.value.setRGB(...lut.skyZenith); sky.uniforms.uHorizon.value.setRGB(...lut.skyHorizon); sky.uniforms.uSunColor.value.setRGB(...lut.sunColor);
          if (scene.fog) scene.fog.color.setHex(lut.fogHex);
          if (gpuPill) {
            gpuPill.textContent = gpuInfo.shortName + (gpuInfo.hasWebGPU ? ' · WGPU' : ''); gpuPill.classList.toggle('hw-on', gpuInfo.rtCapable);
            gpuPill.title = `GPU: ${gpuInfo.rawRenderer}\nTier: ${gpuInfo.tier.toUpperCase()} | WebGPU: ${gpuInfo.hasWebGPU ? 'ano' : 'ne'}\nMega Rework v4: Blade-Runner PBR + skybridges + holograms + flying traffic + volumetric lamps + liquid RT-Hybrid.`;
          }
          if (rtBtn) { rtBtn.textContent = rtMode === 'auto' ? `RT: ${rtOn ? 'ON' : 'AUTO'}` : `RT: ${rtMode.toUpperCase()}`; rtBtn.classList.toggle('active', rtOn); }
          if (blurBtn) { blurBtn.textContent = `BLUR: ${motionBlurOn ? 'ON' : 'OFF'}`; blurBtn.classList.toggle('active', motionBlurOn); }
          if (lutBtn) lutBtn.textContent = lut.label;
        }
        if (rtBtn) rtBtn.addEventListener('click', e => { e.stopPropagation(); rtMode = rtMode === 'auto' ? 'on' : (rtMode === 'on' ? 'off' : 'auto'); syncControls(); });
        if (blurBtn) blurBtn.addEventListener('click', e => { e.stopPropagation(); motionBlurOn = !motionBlurOn; syncControls(); });
        if (lutBtn) lutBtn.addEventListener('click', e => { e.stopPropagation(); lutIdx = (lutIdx + 1) % LUT_PRESETS.length; syncControls(); });
        if (qualSel) qualSel.addEventListener('change', () => setTimeout(syncControls, 60));
        syncControls();
        const origAdd = THREE.Object3D.prototype.add;
        THREE.Object3D.prototype.add = function (...args) {
          for (const c of args) {
            if (c && c.isMesh && c.geometry && c.geometry.type === 'BoxGeometry' && c.geometry.parameters && Math.abs(c.geometry.parameters.width - 0.38) < 0.03) {
              bursts.spawn(c.position.x, c.position.y, c.position.z, (c.material && c.material.color) ? c.material.color.getHex() : 0xffbe0b, 10);
            }
          }
          return origAdd.apply(this, args);
        };
        state = {
          gl, gpuInfo, sky, rain, bursts, city, post, qualSel, prevPos: camera.position.clone(), prevYaw: camera.rotation.y,
          lastW: gl.drawingBufferWidth || 900, lastH: gl.drawingBufferHeight || 500, lastTime: performance.now(),
          getDebug: () => ({
            rework: 'v4-mega-cyber-city',
            gpuInfo: { shortName: gpuInfo.shortName, tier: gpuInfo.tier, rtCapable: gpuInfo.rtCapable, hasWebGPU: gpuInfo.hasWebGPU, isSoftware: gpuInfo.isSoftware },
            rtMode, rtEnabled: isRTOn(), motionBlur: motionBlurOn, lut: LUT_PRESETS[lutIdx].id, quality: qualSel ? qualSel.value : 'normal',
            city: { buildings: city.buildingsCount, ramps: city.rampsCount, hasRoad: city.hasRoad },
          }),
        };
        Object.defineProperty(window, '__CYBER_THEFT_DEBUG', { get: () => state.getDebug() });
      }
      const now = performance.now(), dt = Math.max(0.004, Math.min(0.1, (now - state.lastTime) / 1000)); state.lastTime = now;
      const tSec = now / 1000, q = state.qualSel ? state.qualSel.value : 'normal';
      if (q === 'pixelated') { state.rain.points.visible = false; state.bursts.points.visible = false; state.sky.mesh.visible = false; return origRender(scene, camera); }
      state.rain.points.visible = true; state.bursts.points.visible = true; state.sky.mesh.visible = true;
      const dw = state.gl.drawingBufferWidth || 900, dh = state.gl.drawingBufferHeight || 500;
      if (dw !== state.lastW || dh !== state.lastH) { state.lastW = dw; state.lastH = dh; state.post.resize(dw, dh); }
      const moveDist = camera.position.distanceTo(state.prevPos), speedNorm = Math.min(1.0, (moveDist / dt) / 36.0);
      const turnVel = Math.max(-1.0, Math.min(1.0, (camera.rotation.y - state.prevYaw) / dt * 0.45));
      state.prevPos.copy(camera.position); state.prevYaw = camera.rotation.y;
      state.sky.mesh.position.set(camera.position.x, 0, camera.position.z); state.sky.uniforms.uTime.value = tSec;
      state.rain.uniforms.uTime.value = tSec; state.rain.uniforms.uCenter.value.copy(camera.position); state.rain.uniforms.uPixelRatio.value = Math.min(window.devicePixelRatio || 1, 1.75);
      state.bursts.uniforms.uTime.value = tSec; state.bursts.uniforms.uPixelRatio.value = Math.min(window.devicePixelRatio || 1, 1.75);
      state.city.update(tSec, dt);
      state.post.uniforms.uTime.value = tSec; state.post.uniforms.uSpeed.value = speedNorm; state.post.uniforms.uTurnVel.value = turnVel;
      state.post.render(origRender, scene, camera);
    };
    return inst;
  }
  WrappedWebGLRenderer.prototype = OrigWebGLRenderer.prototype;
  Object.setPrototypeOf(WrappedWebGLRenderer, OrigWebGLRenderer);
  window.THREE.WebGLRenderer = WrappedWebGLRenderer;
}
window.CyberTheftGFX = { LUT_PRESETS, detectGPU };
})();