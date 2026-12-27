(function () {
'use strict';

// CYBER THEFT 3D v5.1 (ct6) — Real Lofted Sculpted PBR Models & Meshes
// Replaces boxy vehicles, bikes+riders, police, SWAT, tanks, chopper, characters,
// gooseneck streetlamps, organic trees, ribbed hazard barrels, garages & rooftops.
// Non-invasive: preserves game.js, verifyTierAccess() PRO gate, physics & audio.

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

const P = window.CyberTheftPBR;
const { hash2, smoothNoise, fbm, setSRGB, heightToNormal, createLoftedBody, createPBRTextures, buildGeometryCache, upgradeVehicleGroup, upgradeCharacterGroup, upgradeChopperGroup } = P;

function createSleekTowerPBR(aniso, style) {
  const W = 256, H = 512;
  const cCan = document.createElement('canvas'), eCan = document.createElement('canvas'), rCan = document.createElement('canvas');
  cCan.width = eCan.width = rCan.width = W; cCan.height = eCan.height = rCan.height = H;
  const cCtx = cCan.getContext('2d'), eCtx = eCan.getContext('2d'), rCtx = rCan.getContext('2d'), hData = new Float32Array(256 * 256);
  cCtx.fillStyle = style === 'glass' ? '#0f1626' : '#1d1a24'; cCtx.fillRect(0, 0, W, H);
  eCtx.fillStyle = '#000'; eCtx.fillRect(0, 0, W, H); rCtx.fillStyle = style === 'glass' ? '#383838' : '#909090'; rCtx.fillRect(0, 0, W, H);
  const floorH = style === 'glass' ? 16 : 24, colW = style === 'glass' ? 16 : 24;
  for (let y = 0; y < H; y += floorH) {
    const fs = hash2(y * 0.17, style === 'glass' ? 3.1 : 7.3), bias = fs > 0.72 ? 0.58 : (fs > 0.42 ? 0.25 : 0.08);
    cCtx.fillStyle = style === 'glass' ? '#1a2338' : '#2a2430'; cCtx.fillRect(0, y, W, 4); rCtx.fillStyle = '#b4b4b4'; rCtx.fillRect(0, y, W, 4);
    for (let x = 0; x < W; x += colW) {
      if (hash2(x * 0.21 + 1.3, y * 0.31 + (style === 'glass' ? 5.1 : 9.7)) < bias) {
        const t = hash2(x * 0.11, y * 0.09);
        const wc = style === 'glass' ? (t < 0.5 ? '#ffe0a8' : (t < 0.8 ? '#8ae6ff' : (t < 0.94 ? '#63b3ff' : '#ff4d94'))) : (t < 0.7 ? '#ffcf86' : (t < 0.92 ? '#ffb35c' : '#7ae8ff'));
        const a = 0.45 + 0.45 * hash2(x, y), g = cCtx.createLinearGradient(x + 2, y + 5, x + 2, y + floorH - 2);
        g.addColorStop(0, wc); g.addColorStop(1, '#1e2b42'); cCtx.globalAlpha = a; cCtx.fillStyle = g; cCtx.fillRect(x + 2, y + 5, colW - 4, floorH - 6);
        eCtx.globalAlpha = a * 0.78; eCtx.fillStyle = wc; eCtx.fillRect(x + 2, y + 5, colW - 4, floorH - 6); cCtx.globalAlpha = eCtx.globalAlpha = 1;
      } else { cCtx.fillStyle = style === 'glass' ? '#131d32' : '#18141f'; cCtx.fillRect(x + 2, y + 5, colW - 4, floorH - 6); }
      cCtx.fillStyle = style === 'glass' ? '#202b44' : '#322b38'; cCtx.fillRect(x, y, 2, floorH); rCtx.fillStyle = '#c8c8c8'; rCtx.fillRect(x, y, 2, floorH);
    }
    if (style === 'glass' && (y / floorH) % 9 === 3) { const bc = fs > 0.5 ? '#00f0ff' : '#ff2a85'; cCtx.fillStyle = eCtx.fillStyle = bc; cCtx.fillRect(0, y + 1, W, 2); eCtx.fillRect(0, y + 1, W, 2); }
  }
  for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) hData[y * 256 + x] = ((x % colW < 2) || (y % floorH < 4)) ? 0.85 : 0.25;
  const map = setSRGB(new THREE.CanvasTexture(cCan)), emMap = setSRGB(new THREE.CanvasTexture(eCan)), roughMap = new THREE.CanvasTexture(rCan), normMap = heightToNormal(hData, 256, 2.2);
  [map, emMap, roughMap, normMap].forEach(t => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = aniso; });
  return { map, emissiveMap: emMap, roughnessMap: roughMap, normalMap: normMap };
}

function createLiquidAsphaltPBR(aniso) {
  const S = 256, rCan = document.createElement('canvas'); rCan.width = rCan.height = S;
  const ctx = rCan.getContext('2d'), img = ctx.createImageData(S, S), d = img.data, hData = new Float32Array(S * S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const fine = fbm((x / S) * 12, (y / S) * 12, 3), pud = fbm((x / S) * 3.5 + 1.4, (y / S) * 3.5 + 4.2, 3);
    const pm = pud > 0.50 ? Math.min(1, (pud - 0.50) * 6.0) : 0, rv = Math.round(Math.max(0.06, Math.min(0.88, (0.56 + fine * 0.20) * (1 - pm) + 0.08 * pm)) * 255);
    const i = (y * S + x) * 4; d[i] = d[i + 1] = d[i + 2] = rv; d[i + 3] = 255; hData[y * S + x] = (fine * 0.35) * (1 - pm * 0.88);
  }
  ctx.putImageData(img, 0, 0);
  const roughMap = new THREE.CanvasTexture(rCan), normMap = heightToNormal(hData, S, 1.1);
  [roughMap, normMap].forEach(t => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(14, 14); t.anisotropy = aniso; });
  return { roughnessMap: roughMap, normalMap: normMap };
}

function createHoloBillboardTex(seed) {
  const W = 256, H = 512, c = document.createElement('canvas'); c.width = W; c.height = H; const ctx = c.getContext('2d');
  const th = [
    { b1:'#051a2e', b2:'#00f0ff', fg:'#fff', a:'#ff2a85', t:'ARGAN', s:'CORP // 2099' },
    { b1:'#26061a', b2:'#ff007f', fg:'#ffe6f2', a:'#00f0ff', t:'NEON', s:'CYBER DRIVE' },
    { b1:'#1a1204', b2:'#ffbe0b', fg:'#fff6d6', a:'#ff4d2e', t:'KAIJU', s:'RAMEN 24H' },
    { b1:'#041f18', b2:'#00ff88', fg:'#e6fff2', a:'#00d4ff', t:'SYNTH', s:'BIO-AUGMENT' },
  ][seed % 4];
  const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, th.b1); g.addColorStop(0.55, '#0b0e1e'); g.addColorStop(1, th.b1);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); ctx.strokeStyle = th.b2; ctx.lineWidth = 10; ctx.strokeRect(10, 10, W - 20, H - 20);
  ctx.strokeStyle = th.a; ctx.lineWidth = 8; ctx.beginPath(); ctx.arc(128, 165, 74, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = th.b2; ctx.globalAlpha = 0.25; ctx.beginPath(); ctx.arc(128, 165, 58, 0, Math.PI * 2); ctx.fill(); ctx.globalAlpha = 1;
  for (let i = 0; i < 8; i++) { const bh = 28 + hash2(seed, i) * 70; ctx.fillStyle = i % 2 === 0 ? th.b2 : th.a; ctx.fillRect(36 + i * 24, 345 - bh, 15, bh); }
  ctx.fillStyle = th.fg; ctx.font = 'bold 54px sans-serif'; ctx.textAlign = 'center'; ctx.fillText(th.t, 128, 415);
  ctx.fillStyle = th.b2; ctx.font = 'bold 24px monospace'; ctx.fillText(th.s, 128, 456);
  ctx.fillStyle = 'rgba(0,0,0,0.22)'; for (let y = 0; y < H; y += 6) ctx.fillRect(0, y, W, 2);
  return setSRGB(new THREE.CanvasTexture(c));
}

function buildCityEnvMap(renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const s = new THREE.Scene(); s.background = new THREE.Color(0x1f2a4a);
  [
    { p: [18, 12, 16], s: [18, 6, 1], c: 0xffd28a, k: 1.35 }, { p: [0, 9, -18], s: [26, 4, 1], c: 0xff2a85, k: 1.2 },
    { p: [-18, 8, 0], s: [1, 4, 28], c: 0x22e8ff, k: 1.25 }, { p: [18, 7, -8], s: [1, 3, 24], c: 0x9b5cff, k: 1.1 },
    { p: [0, 18, 0], s: [32, 1, 32], c: 0x3b4d8c, k: 1.4 }, { p: [0, -10, 0], s: [40, 1, 40], c: 0x2b3656, k: 0.9 },
  ].forEach(o => { const m = new THREE.Mesh(new THREE.BoxGeometry(...o.s), new THREE.MeshBasicMaterial({ color: new THREE.Color(o.c).multiplyScalar(o.k) })); m.position.set(...o.p); s.add(m); });
  const rt = pmrem.fromScene(s, 0.036); pmrem.dispose(); return rt.texture;
}

function createAtmosphereSkyDome(radius = 560) {
  const uniforms = {
    uTime: { value: 0 }, uSunDir: { value: new THREE.Vector3(0.55, 0.28, 0.78).normalize() },
    uZenith: { value: new THREE.Color(...LUT_PRESETS[0].skyZenith) }, uHorizon: { value: new THREE.Color(...LUT_PRESETS[0].skyHorizon) },
    uSunColor: { value: new THREE.Color(...LUT_PRESETS[0].sunColor) },
  };
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 32, 20), new THREE.ShaderMaterial({
    uniforms, side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: `varying vec3 vDir; void main(){ vDir=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
    fragmentShader: `varying vec3 vDir; uniform float uTime; uniform vec3 uSunDir; uniform vec3 uZenith; uniform vec3 uHorizon; uniform vec3 uSunColor;
      float hash(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453123); }
      float noise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }
      float fbm(vec2 p){ float v=0.0,a=0.5; for(int i=0;i<4;i++){ v+=a*noise(p); p*=2.04; a*=0.5; } return v; }
      void main(){ vec3 d=normalize(vDir); vec3 sky=mix(uZenith,uHorizon,exp(-max(0.0,d.y)*3.4));
        float mu=max(0.0,dot(d,normalize(uSunDir))), g=0.76; sky+=uSunColor*min(2.2,(1.0-g*g)/pow(max(0.14,1.0+g*g-2.0*g*mu),1.5))*0.08;
        float sa=acos(clamp(mu,-1.0,1.0)); if(sa<0.075 && d.y>0.03) sky=mix(sky,uSunColor*1.15,smoothstep(0.075,0.062,sa));
        if(d.y>0.04){ float cl=fbm((d.xz/(d.y+0.25)*0.55+vec2(uTime*0.01,uTime*0.006))*2.2); sky+=mix(uHorizon*1.35,uSunColor*0.75,mu*0.5)*smoothstep(0.45,0.78,cl)*smoothstep(0.04,0.26,d.y)*smoothstep(0.92,0.35,d.y)*0.30; }
        if(d.y>0.14){ float st=hash(floor(d.xz/(d.y+0.08)*165.0)); if(st>0.994) sky+=vec3(0.78,0.90,1.0)*(0.65+0.35*sin(uTime*2.8+st*420.0))*smoothstep(0.14,0.45,d.y)*0.85; }
        gl_FragColor=vec4(sky+uHorizon*exp(-abs(d.y)*12.0)*0.48,1.0); }`,
  }));
  mesh.frustumCulled = false; mesh.name = '__ct_skydome'; return { mesh, uniforms };
}

function createGPURainSystem(count = 1600) {
  const geo = new THREE.BufferGeometry(), seeds = new Float32Array(count * 3), cols = new Float32Array(count * 3);
  const pal = [[0, 0.92, 1], [1, 0.12, 0.62], [0.75, 0.86, 1]];
  for (let i = 0; i < count; i++) { seeds[i*3]=(Math.random()-0.5)*100; seeds[i*3+1]=Math.random()*38; seeds[i*3+2]=(Math.random()-0.5)*100; const c=pal[i%3]; cols[i*3]=c[0]; cols[i*3+1]=c[1]; cols[i*3+2]=c[2]; }
  geo.setAttribute('position', new THREE.BufferAttribute(seeds, 3)); geo.setAttribute('aColor', new THREE.BufferAttribute(cols, 3));
  const uniforms = { uTime: { value: 0 }, uCenter: { value: new THREE.Vector3() }, uPixelRatio: { value: 1 } };
  const points = new THREE.Points(geo, new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `attribute vec3 aColor; varying vec3 vColor; varying float vAlpha; uniform float uTime; uniform vec3 uCenter; uniform float uPixelRatio; void main(){ vec3 p=position; p.x=uCenter.x+mod(p.x-uCenter.x+50.0,100.0)-50.0; p.z=uCenter.z+mod(p.z-uCenter.z+50.0,100.0)-50.0; p.y=mod(p.y-uTime*13.0,38.0); vec4 mv=modelViewMatrix*vec4(p,1.0); float d=max(1.0,-mv.z); gl_PointSize=clamp((18.0*uPixelRatio)/d,1.2,7.5); vColor=aColor; vAlpha=smoothstep(54.0,9.0,d)*0.36; gl_Position=projectionMatrix*mv; }`,
    fragmentShader: `varying vec3 vColor; varying float vAlpha; void main(){ vec2 uv=gl_PointCoord-0.5; uv.x*=2.2; float d=length(uv); if(d>0.5) discard; gl_FragColor=vec4(vColor*1.3,pow(1.0-d*2.0,1.8)*vAlpha); }`,
  }));
  points.frustumCulled = false; points.name = '__ct_rain'; return { points, uniforms };
}

function createGPUBurstPool(maxCount = 512) {
  const geo = new THREE.BufferGeometry(), o = new Float32Array(maxCount*3), v = new Float32Array(maxCount*3), c = new Float32Array(maxCount*3), b = new Float32Array(maxCount).fill(-100), l = new Float32Array(maxCount).fill(0.5);
  const aO=new THREE.BufferAttribute(o,3), aV=new THREE.BufferAttribute(v,3), aC=new THREE.BufferAttribute(c,3), aB=new THREE.BufferAttribute(b,1), aL=new THREE.BufferAttribute(l,1);
  geo.setAttribute('position',aO); geo.setAttribute('aVel',aV); geo.setAttribute('aColor',aC); geo.setAttribute('aBirth',aB); geo.setAttribute('aLife',aL);
  const uniforms = { uTime: { value: 0 }, uPixelRatio: { value: 1 } };
  const points = new THREE.Points(geo, new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `attribute vec3 aVel; attribute vec3 aColor; attribute float aBirth; attribute float aLife; varying vec3 vColor; varying float vAlpha; uniform float uTime; uniform float uPixelRatio; void main(){ float age=uTime-aBirth; if(age<0.0||age>aLife){ gl_Position=vec4(2,2,2,1); gl_PointSize=0.0; vAlpha=0.0; vColor=aColor; return; } float t=age/aLife; vec3 p=position+aVel*age+vec3(0,-9.0*age*age,0); if(p.y<0.1) p.y=0.1; vec4 mv=modelViewMatrix*vec4(p,1.0); gl_PointSize=clamp((42.0*(1.0-t*0.65)*uPixelRatio)/max(1.0,-mv.z),1.8,28.0); vColor=aColor*(1.8-t*0.6); vAlpha=(1.0-t)*(1.0-t); gl_Position=projectionMatrix*mv; }`,
    fragmentShader: `varying vec3 vColor; varying float vAlpha; void main(){ float d=length(gl_PointCoord-0.5); if(d>0.5) discard; gl_FragColor=vec4(vColor,pow(1.0-d*2.0,1.6)*vAlpha); }`,
  }));
  points.frustumCulled = false; points.name = '__ct_bursts'; let cur = 0;
  return { points, uniforms, spawn(x, y, z, hex, cnt = 8) { const col = new THREE.Color(hex), now = uniforms.uTime.value; for (let i = 0; i < Math.min(cnt, 48); i++) { const idx = cur; cur = (cur + 1) % maxCount; o[idx*3]=x+(Math.random()-0.5)*0.3; o[idx*3+1]=y; o[idx*3+2]=z+(Math.random()-0.5)*0.3; v[idx*3]=(Math.random()-0.5)*14; v[idx*3+1]=2.5+Math.random()*9.5; v[idx*3+2]=(Math.random()-0.5)*14; c[idx*3]=col.r; c[idx*3+1]=col.g; c[idx*3+2]=col.b; b[idx]=now; l[idx]=0.4+Math.random()*0.4; } aO.needsUpdate=aV.needsUpdate=aC.needsUpdate=aB.needsUpdate=aL.needsUpdate=true; } };
}

function rebuildCyberCity(scene, aniso, pbr, geo) {
  const glassTex = createSleekTowerPBR(aniso, 'glass'), brickTex = createSleekTowerPBR(aniso, 'brick');
  const roadTex = createLiquidAsphaltPBR(aniso), holoMats = [0,1,2,3].map(i => new THREE.MeshBasicMaterial({ map: createHoloBillboardTex(i), side: THREE.DoubleSide }));
  const buildings = [], ramps = [], lamps = [], poles = [], treeTrunks = [], treeCrowns = [], barrels = [], pickups = [], garageGroups = [];
  let roadMesh = null, oldSun = null;
  scene.traverse(obj => {
    if (obj.isGroup && obj.children.length === 3 && obj.children.some(c => c.isMesh && c.geometry && c.geometry.type === 'BoxGeometry' && c.geometry.parameters && Math.abs(c.geometry.parameters.width - 9.6) < 0.1)) { garageGroups.push(obj); return; }
    if (!obj.isMesh || !obj.geometry || !obj.geometry.parameters) return;
    const p = obj.geometry.parameters, t = obj.geometry.type;
    if (t === 'PlaneGeometry' && p.width >= 800 && p.width <= 900) roadMesh = obj;
    else if (t === 'SphereGeometry' && Math.abs((p.radius || 0) - 22) < 1) oldSun = obj;
    else if (t === 'BoxGeometry' && p.width >= 23 && p.width <= 29 && p.depth >= 23 && p.depth <= 29 && p.height >= 20) buildings.push({ mesh: obj, x: obj.position.x, z: obj.position.z, w: p.width, d: p.depth, h: p.height });
    else if (t === 'BoxGeometry' && Math.abs(p.width - 5.2) < 0.15 && Math.abs(p.depth - 9.5) < 0.15) ramps.push({ x: obj.position.x, z: obj.position.z, yaw: obj.rotation.y });
    else if (t === 'BoxGeometry' && Math.abs(p.width - 1.2) < 0.05 && Math.abs(p.height - 0.18) < 0.05) lamps.push(obj);
    else if (t === 'CylinderGeometry' && Math.abs(p.radiusTop - 0.12) < 0.02 && Math.abs(p.height - 6.2) < 0.1) poles.push(obj);
    else if (t === 'CylinderGeometry' && Math.abs(p.radiusTop - 0.35) < 0.03 && Math.abs(p.height - 3.2) < 0.1) treeTrunks.push(obj);
    else if (t === 'ConeGeometry' && Math.abs(p.radius - 2.6) < 0.1 && Math.abs(p.height - 5.5) < 0.1) treeCrowns.push(obj);
    else if (t === 'CylinderGeometry' && Math.abs(p.radiusTop - 0.65) < 0.04 && Math.abs(p.height - 1.7) < 0.1) barrels.push(obj);
    else if (t === 'OctahedronGeometry' && Math.abs(p.radius - 1.1) < 0.08) pickups.push(obj);
  });
  if (oldSun) oldSun.visible = false;
  if (roadMesh && roadMesh.material) { roadMesh.material.roughnessMap = roadTex.roughnessMap; roadMesh.material.normalMap = roadTex.normalMap; roadMesh.material.normalScale.set(0.32, 0.32); roadMesh.material.roughness = 0.88; roadMesh.material.metalness = 0.20; roadMesh.material.envMapIntensity = 0.34; roadMesh.material.color.setHex(0xb4c2d8); roadMesh.material.needsUpdate = true; }

  const enhGroup = new THREE.Group(); enhGroup.name = '__ct_mega_city';
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x161c2e, roughness: 0.72, metalness: 0.35 });
  const glassWallMats = [0x9fb8d8, 0xc0d0ea, 0x8eaac8].map(hex => new THREE.MeshStandardMaterial({ color: hex, map: glassTex.map, emissiveMap: glassTex.emissiveMap, emissive: new THREE.Color(0xffffff), emissiveIntensity: 0.92, roughnessMap: glassTex.roughnessMap, normalMap: glassTex.normalMap, normalScale: new THREE.Vector2(0.7, 0.7), metalness: 0.62, roughness: 0.36, envMapIntensity: 1.05 }));
  const brickWallMats = [0xc2a8a4, 0xb8b2c4].map(hex => new THREE.MeshStandardMaterial({ color: hex, map: brickTex.map, emissiveMap: brickTex.emissiveMap, emissive: new THREE.Color(0xffdfa8), emissiveIntensity: 0.72, roughnessMap: brickTex.roughnessMap, normalMap: brickTex.normalMap, normalScale: new THREE.Vector2(0.9, 0.9), metalness: 0.24, roughness: 0.72, envMapIntensity: 0.75 }));
  const cyanMat = new THREE.MeshBasicMaterial({ color: 0x00f0ff }), pinkMat = new THREE.MeshBasicMaterial({ color: 0xff1c8a }), amberMat = new THREE.MeshBasicMaterial({ color: 0xffc857 }), greenMat = new THREE.MeshBasicMaterial({ color: 0x00ff99 });
  const ribGeo = new THREE.BoxGeometry(1.15, 1, 1.15), canopyGeo = new THREE.BoxGeometry(1, 0.45, 3.2), hvacGeo = new THREE.BoxGeometry(6.2, 2.4, 4.8), spireGeo = new THREE.CylinderGeometry(0.10, 0.36, 13, 6), beaconGeo = new THREE.SphereGeometry(0.62, 8, 6), holoGeo = new THREE.PlaneGeometry(8.5, 17);
  const beacons = [], fans = [], gyros = [];

  for (let i = 0; i < buildings.length; i++) {
    const b = buildings[i], wm = (i % 3 !== 0) ? glassWallMats[i % 3] : brickWallMats[i % 2];
    b.mesh.material = [wm, wm, roofMat, roofMat, wm, wm];
    if (i % 2 === 0) for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const r = new THREE.Mesh(ribGeo, pbr.darkSteelMat); r.scale.y = b.h; r.position.set(b.x + sx * (b.w * 0.5 + 0.1), b.h * 0.5 + 0.35, b.z + sz * (b.d * 0.5 + 0.1)); enhGroup.add(r); }
    const can = new THREE.Mesh(canopyGeo, pbr.darkSteelMat); can.scale.x = b.w + 1.2; can.position.set(b.x, 4.8, b.z + b.d * 0.5 + 1.2);
    const cs = new THREE.Mesh(new THREE.BoxGeometry(b.w + 1.2, 0.22, 0.28), i % 3 === 0 ? pinkMat : (i % 2 === 0 ? cyanMat : amberMat)); cs.position.set(b.x, 4.55, b.z + b.d * 0.5 + 2.7);
    const roofY = b.h + 0.7, ac = new THREE.Mesh(hvacGeo, pbr.darkSteelMat); ac.position.set(b.x + (i % 2 === 0 ? 1 : -1) * b.w * 0.18, roofY + 1.2, b.z - b.d * 0.15); enhGroup.add(can, cs, ac);
    if (i % 3 === 0) { const fr = new THREE.Mesh(new THREE.TorusGeometry(1.15, 0.14, 6, 16), pbr.titaniumMat); fr.rotation.x = Math.PI * 0.5; fr.position.set(ac.position.x, roofY + 2.52, ac.position.z); const bl = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.05, 0.34), pbr.carbonMat); bl.position.copy(fr.position); enhGroup.add(fr, bl); fans.push(bl); }
    if (i % 5 === 2) { const ds = new THREE.Mesh(geo.satDish, pbr.titaniumMat); ds.position.set(b.x - b.w * 0.25, roofY + 1.6, b.z + b.d * 0.22); ds.rotation.set(0.65, i * 0.9, 0); const dm = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.20, 1.8, 8), pbr.darkSteelMat); dm.position.set(ds.position.x, roofY + 0.9, ds.position.z); enhGroup.add(ds, dm); }
    if (b.h < 34 && i % 6 === 1) { const wt = new THREE.Mesh(geo.waterTank, new THREE.MeshStandardMaterial({ color: 0x4b3b34, roughness: 0.85, metalness: 0.18 })); wt.position.set(b.x + b.w * 0.22, roofY + 2.1, b.z + b.d * 0.2); enhGroup.add(wt); for (const [lx, lz] of [[-0.9,-0.9],[0.9,-0.9],[-0.9,0.9],[0.9,0.9]]) { const lg = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.10, 2.2, 6), pbr.darkSteelMat); lg.position.set(wt.position.x + lx, roofY + 1.1, wt.position.z + lz); enhGroup.add(lg); } }
    if (b.h >= 30 && i % 2 === 0) { const cr = new THREE.Mesh(new THREE.BoxGeometry(b.w * 0.74, 3.6, b.d * 0.74), pbr.darkSteelMat); cr.position.set(b.x, roofY + 1.8, b.z); const cb = new THREE.Mesh(new THREE.BoxGeometry(b.w * 0.76, 0.42, b.d * 0.76), i % 4 === 0 ? cyanMat : pinkMat); cb.position.set(b.x, roofY + 3.4, b.z); const sp = new THREE.Mesh(spireGeo, pbr.darkSteelMat); sp.position.set(b.x, roofY + 9.5, b.z); const bm = new THREE.MeshBasicMaterial({ color: i % 4 === 0 ? 0xff1144 : 0x00f0ff }); const bn = new THREE.Mesh(beaconGeo, bm); bn.position.set(b.x, roofY + 16.2, b.z); enhGroup.add(cr, cb, sp, bn); beacons.push({ mat: bm, phase: i * 0.75, isRed: i % 4 === 0 }); }
    if (i % 3 === 1 && b.h >= 24) { const sd = i % 2 === 0 ? 1 : -1, bb = new THREE.Mesh(holoGeo, holoMats[i % 4]); bb.position.set(b.x + sd * (b.w * 0.5 + 1.35), 14 + (i % 4) * 2.5, b.z + b.d * 0.1); bb.rotation.y = sd > 0 ? Math.PI * 0.5 : -Math.PI * 0.5; enhGroup.add(bb); }
    if (i % 3 === 0) { const k = new THREE.Mesh(new THREE.BoxGeometry(1.5, 2.35, 0.9), pbr.darkSteelMat); k.position.set(b.x - b.w * 0.25, 1.54, b.z + b.d * 0.5 + 1.5); const sc = new THREE.Mesh(new THREE.BoxGeometry(1.15, 1.35, 0.06), holoMats[i % 4]); sc.position.set(k.position.x, 1.85, k.position.z + 0.46); enhGroup.add(k, sc); }
    if (i % 4 === 0) for (const ox of [-b.w * 0.46, -b.w * 0.32, b.w * 0.32, b.w * 0.46]) { const bol = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.95, 8), pbr.titaniumMat); bol.position.set(b.x + ox, 0.82, b.z + b.d * 0.5 + 3.2); enhGroup.add(bol); }
  }

  poles.forEach(p => { p.visible = false; });
  const coneGeo = new THREE.ConeGeometry(2.75, 6.2, 24, 1, true);
  const coneMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.FrontSide,
    vertexShader: `varying vec2 vUv; varying vec3 vN; varying vec3 vV; void main(){ vUv=uv; vN=normalize(normalMatrix*normal); vec4 mv=modelViewMatrix*vec4(position,1.0); vV=normalize(-mv.xyz); gl_Position=projectionMatrix*mv; }`,
    fragmentShader: `varying vec2 vUv; varying vec3 vN; varying vec3 vV; void main(){ float v=smoothstep(0.08,0.84,vUv.y)*smoothstep(1.0,0.86,vUv.y); float e=pow(clamp(abs(dot(normalize(vN),normalize(vV))),0.0,1.0),2.8); gl_FragColor=vec4(1.0,0.78,0.44,v*e*mix(0.45,1.0,vUv.y)*0.13); }`,
  });
  lamps.forEach((l, i) => {
    l.visible = false; const bx = l.position.x + 0.4, bz = l.position.z;
    const gp = new THREE.Mesh(geo.lampPole, pbr.darkSteelMat); gp.position.set(bx, 0.36, bz);
    const gb = new THREE.Mesh(geo.lampBase, pbr.titaniumMat); gb.position.set(bx, 0.36, bz);
    const hd = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.16, 0.46), pbr.darkSteelMat); hd.position.set(bx - 0.88, 6.26, bz);
    const ln = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.06, 0.34), pbr.hlEmitMat); ln.position.set(bx - 0.88, 6.17, bz);
    enhGroup.add(gp, gb, hd, ln);
    if (i < 90 && i % 2 === 0) { const c = new THREE.Mesh(coneGeo, coneMat); c.position.set(bx - 0.88, 3.08, bz); enhGroup.add(c); }
  });

  treeTrunks.forEach(tr => { tr.visible = false; });
  treeCrowns.forEach((cr, i) => {
    cr.visible = false; const tx = cr.position.x, tz = cr.position.z;
    const tr = new THREE.Mesh(geo.trunkGeo, pbr.barkMat); tr.position.set(tx, 0.32, tz); tr.rotation.y = i * 1.1; tr.castShadow = true; enhGroup.add(tr);
    for (let k = 0; k < 3; k++) { const a = (k / 3) * Math.PI * 2 + i * 0.6, lb = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.15, 2.2, 6), pbr.barkMat); lb.position.set(tx + Math.cos(a) * 0.65, 3.55, tz + Math.sin(a) * 0.65); lb.rotation.set(Math.sin(a) * 0.55, 0, -Math.cos(a) * 0.55); enhGroup.add(lb); }
    [[0,5.2,0,0],[1.15,4.45,0.6,1],[-1.1,4.55,-0.5,1],[0.4,4.35,-1.15,2],[-0.55,5.75,0.55,2]].forEach(([ox, oy, oz, bi], k) => { const bl = new THREE.Mesh(geo.foliageBlobs[bi], pbr.leafMats[(i + k) % 3]); bl.position.set(tx + ox, oy, tz + oz); bl.rotation.set(k * 0.4, i + k * 0.9, 0); bl.castShadow = true; enhGroup.add(bl); });
  });

  // Crisp 55-gal hazard drums with visible FLAMMABLE sleeve, rolled chimes & stiffening hoops!
  barrels.forEach(br => {
    br.geometry = geo.barrelSleeve; br.material = pbr.barrelSleeveMat; br.position.y = 1.16;
    const topC = new THREE.Mesh(geo.barrelCap, pbr.darkSteelMat); topC.position.y = 0.81;
    const botC = topC.clone(); botC.position.y = -0.81;
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.08, 8), pbr.chromeMat); cap.position.set(0.28, 0.86, 0.16);
    for (const ry of [-0.79, -0.26, 0.26, 0.79]) { const rg = new THREE.Mesh(geo.barrelRing, pbr.darkSteelMat); rg.rotation.x = Math.PI * 0.5; rg.position.y = ry; br.add(rg); }
    br.add(topC, botC, cap);
  });

  pickups.forEach(pk => { const r1 = new THREE.Mesh(new THREE.TorusGeometry(1.18, 0.07, 8, 24), pbr.chromeMat); const r2 = new THREE.Mesh(new THREE.TorusGeometry(0.92, 0.06, 8, 22), greenMat); r2.rotation.x = Math.PI * 0.4; pk.scale.setScalar(0.55); pk.add(r1, r2); gyros.push({ r1, r2 }); });

  garageGroups.forEach(gg => {
    gg.children.forEach(ch => { if (ch.isMesh) ch.visible = false; });
    const gRig = new THREE.Group();
    const pL = new THREE.Mesh(new THREE.BoxGeometry(1.1, 5.4, 6.4), pbr.darkSteelMat); pL.position.set(-4.35, 2.7, 0);
    const pR = pL.clone(); pR.position.x = 4.35;
    const roof = new THREE.Mesh(new THREE.BoxGeometry(10.4, 1.3, 7.2), pbr.carbonMat); roof.position.set(0, 5.6, 0);
    const sF = new THREE.Mesh(new THREE.PlaneGeometry(8.6, 1.55), pbr.garageSignMat); sF.position.set(0, 5.65, 3.63);
    const sB = sF.clone(); sB.position.z = -3.63; sB.rotation.y = Math.PI;
    for (const [bx, bz] of [[-4.35,3.6],[4.35,3.6],[-4.35,-3.6],[4.35,-3.6]]) { const bol = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.24, 1.15, 10), pbr.amberEmitMat); bol.position.set(bx, 0.58, bz); gRig.add(bol); }
    const strip = new THREE.Mesh(new THREE.BoxGeometry(9.6, 0.14, 6.6), cyanMat); strip.position.set(0, 4.92, 0);
    gRig.add(pL, pR, roof, sF, sB, strip); gg.add(gRig);
  });

  const BLOCK = 52, GRID = 16;
  for (let gx = 2; gx < GRID - 2; gx += 3) for (let gz = 2; gz < GRID - 2; gz += 3) {
    const cx = gx * BLOCK, cz = gz * BLOCK - 14, acc = (gx + gz) % 2 === 0 ? cyanMat : pinkMat;
    const pL = new THREE.Mesh(new THREE.BoxGeometry(1, 12.5, 1.2), pbr.darkSteelMat); pL.position.set(cx - 9.4, 6.25, cz);
    const pR = pL.clone(); pR.position.x = cx + 9.4;
    const bm = new THREE.Mesh(new THREE.BoxGeometry(20, 1.25, 1.5), pbr.darkSteelMat); bm.position.set(cx, 12.3, cz);
    const sF = new THREE.Mesh(new THREE.BoxGeometry(18.6, 0.30, 0.38), acc); sF.position.set(cx, 11.55, cz + 0.65);
    const sB = sF.clone(); sB.position.z = cz - 0.65;
    const pod = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.9, 0.7), pbr.darkSteelMat); pod.position.set(cx + 3.2, 10.6, cz + 0.6);
    const tg = new THREE.Mesh(new THREE.SphereGeometry(0.20, 8, 6), greenMat); tg.position.set(cx + 3.2, 10.0, cz + 0.96);
    const ta = new THREE.Mesh(new THREE.SphereGeometry(0.20, 8, 6), pbr.amberEmitMat); ta.position.set(cx + 3.2, 10.6, cz + 0.96);
    const tr = new THREE.Mesh(new THREE.SphereGeometry(0.20, 8, 6), pbr.tlEmitMat); tr.position.set(cx + 3.2, 11.2, cz + 0.96);
    enhGroup.add(pL, pR, bm, sF, sB, pod, tg, ta, tr);
    if ((gx + gz) % 2 === 0) { const br = new THREE.Mesh(new THREE.BoxGeometry(36, 3.2, 4.4), pbr.darkSteelMat); br.position.set(cx, 23, cz + 20); const bg = new THREE.Mesh(new THREE.BoxGeometry(35.6, 1.4, 4.55), cyanMat); bg.position.set(cx, 23, cz + 20); enhGroup.add(br, bg); }
  }
  const ringGeo = new THREE.TorusGeometry(4.6, 0.20, 8, 28);
  ramps.forEach(r => { const h1 = new THREE.Mesh(ringGeo, greenMat); h1.position.set(r.x, 4.5, r.z); h1.rotation.y = r.yaw; const h2 = new THREE.Mesh(ringGeo, cyanMat); h2.position.set(r.x, 5.2, r.z); h2.rotation.y = r.yaw; h2.scale.setScalar(0.84); enhGroup.add(h1, h2); });

  const spinners = [], spHullGeo = createLoftedBody([[-2.4,-0.22,0.40,0.85,1.02,0.72],[0,-0.25,0.52,0.92,1.10,0.78],[2.4,-0.18,0.22,0.68,0.82,0.55]]), trailGeo = new THREE.BoxGeometry(0.18, 0.14, 14);
  const headMat = new THREE.MeshBasicMaterial({ color: 0xccf8ff }), tailMat = new THREE.MeshBasicMaterial({ color: 0xff1155 });
  for (let i = 0; i < 36; i++) {
    const sg = new THREE.Group(); sg.add(new THREE.Mesh(spHullGeo, pbr.darkSteelMat));
    const hl = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.16, 0.18), headMat); hl.position.set(0, 0, 2.38);
    const tL = new THREE.Mesh(trailGeo, tailMat); tL.position.set(-0.75, 0, -9.2); const tR = tL.clone(); tR.position.x = 0.75; sg.add(hl, tL, tR);
    const axis = i % 2 === 0 ? 'x' : 'z', lane = 120 + (i % 6) * 105, alt = 34 + (i % 5) * 12, dir = (i % 4 < 2) ? 1 : -1, spd = 28 + (i % 7) * 9;
    if (axis === 'x') { sg.rotation.y = dir > 0 ? Math.PI * 0.5 : -Math.PI * 0.5; sg.position.set((i * 73) % 800, alt, lane); } else { sg.rotation.y = dir > 0 ? 0 : Math.PI; sg.position.set(lane, alt, (i * 97) % 800); }
    enhGroup.add(sg); spinners.push({ g: sg, axis, dir, spd });
  }
  const megaMat = new THREE.MeshStandardMaterial({ color: 0x263252, map: glassTex.map, emissiveMap: glassTex.emissiveMap, emissive: new THREE.Color(0x9fb8ff), emissiveIntensity: 0.28, roughness: 0.82, metalness: 0.2 });
  for (let i = 0; i < 28; i++) { const a = (i / 28) * Math.PI * 2, rad = 520 + (i % 3) * 45, h = 110 + hash2(i, 4.1) * 180, w = 36 + hash2(i, 9.2) * 40; const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, w), megaMat); m.position.set(416 + Math.cos(a) * rad, h * 0.5 - 10, 416 + Math.sin(a) * rad); enhGroup.add(m); }
  const beamGeo = new THREE.ConeGeometry(28, 360, 12, 1, true), beamMat = new THREE.MeshBasicMaterial({ color: 0x00eaff, transparent: true, opacity: 0.04, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }), searchlights = [];
  [[220,220],[600,220],[220,600],[600,600]].forEach(([sx, sz], i) => { const pv = new THREE.Group(); pv.position.set(sx, 10, sz); const cn = new THREE.Mesh(beamGeo, beamMat); cn.position.y = 180; cn.rotation.x = Math.PI; pv.add(cn); enhGroup.add(pv); searchlights.push({ pivot: pv, phase: i * 1.57 }); });
  scene.add(enhGroup);
  return {
    buildingsCount: buildings.length, rampsCount: ramps.length, treesCount: treeCrowns.length, lampsCount: lamps.length, barrelsCount: barrels.length, garagesCount: garageGroups.length, hasRoad: Boolean(roadMesh),
    update(t, dt) {
      for (const b of beacons) { const on = Math.sin(t * 3.8 + b.phase) > 0.2; b.mat.color.setHex(b.isRed ? (on ? 0xff1144 : 0x330511) : (on ? 0x00f0ff : 0x053344)); }
      for (let i = 0; i < fans.length; i++) fans[i].rotation.y += dt * (4.5 + (i % 3) * 1.5);
      for (const g of gyros) { g.r1.rotation.y += dt * 1.8; g.r2.rotation.z -= dt * 2.4; }
      for (const s of spinners) { if (s.axis === 'x') { s.g.position.x += s.dir * s.spd * dt; if (s.g.position.x > 880) s.g.position.x = -60; if (s.g.position.x < -60) s.g.position.x = 880; } else { s.g.position.z += s.dir * s.spd * dt; if (s.g.position.z > 880) s.g.position.z = -60; if (s.g.position.z < -60) s.g.position.z = 880; } }
      for (const sl of searchlights) { sl.pivot.rotation.z = Math.sin(t * 0.42 + sl.phase) * 0.38; sl.pivot.rotation.x = Math.cos(t * 0.31 + sl.phase) * 0.30; }
    },
  };
}

function createPostPipeline(renderer, width, height, gpuInfo) {
  const makeRT = (w, h) => new THREE.WebGLRenderTarget(Math.max(16, Math.round(w)), Math.max(16, Math.round(h)), { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, format: THREE.RGBAFormat, depthBuffer: true, stencilBuffer: false });
  let sceneRT = makeRT(width, height), bRT1 = makeRT(width * 0.4, height * 0.4), bRT2 = makeRT(width * 0.4, height * 0.4);
  const quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), quadGeo = new THREE.PlaneGeometry(2, 2);
  const brightScene = new THREE.Scene(), brightMat = new THREE.ShaderMaterial({
    uniforms: { tScene: { value: sceneRT.texture }, uThreshold: { value: 0.72 } },
    vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0,1); }`,
    fragmentShader: `varying vec2 vUv; uniform sampler2D tScene; uniform float uThreshold; void main(){ vec3 c=texture2D(tScene,vUv).rgb; float s=clamp((max(c.r,max(c.g,c.b))*0.72+dot(c,vec3(0.2126,0.7152,0.0722))*0.28-uThreshold)/0.26,0.0,1.0); gl_FragColor=vec4(c*s*s,1.0); }`,
    depthTest: false, depthWrite: false,
  }); brightScene.add(new THREE.Mesh(quadGeo, brightMat));
  const blurScene = new THREE.Scene(), blurMat = new THREE.ShaderMaterial({
    uniforms: { tInput: { value: bRT1.texture }, uDir: { value: new THREE.Vector2(1 / Math.max(1, bRT1.width), 0) } },
    vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0,1); }`,
    fragmentShader: `varying vec2 vUv; uniform sampler2D tInput; uniform vec2 uDir; void main(){ vec3 s=texture2D(tInput,vUv).rgb*0.227027+texture2D(tInput,vUv+uDir*1.384615).rgb*0.316216+texture2D(tInput,vUv-uDir*1.384615).rgb*0.316216+texture2D(tInput,vUv+uDir*3.230769).rgb*0.070270+texture2D(tInput,vUv-uDir*3.230769).rgb*0.070270; gl_FragColor=vec4(s,1.0); }`,
    depthTest: false, depthWrite: false,
  }); blurScene.add(new THREE.Mesh(quadGeo, blurMat));
  const compScene = new THREE.Scene(), compUniforms = {
    tScene: { value: sceneRT.texture }, tBloom: { value: bRT1.texture }, uTime: { value: 0 }, uSpeed: { value: 0 }, uTurnVel: { value: 0 },
    uExposure: { value: 1.28 }, uBloomStrength: { value: 0.44 }, uMotionBlur: { value: 1.0 }, uRTEnabled: { value: gpuInfo.rtCapable ? 1.0 : 0.0 },
    uRTSteps: { value: gpuInfo.rtSteps || 12 }, uPlayerUV: { value: new THREE.Vector2(0.5, 0.42) }, uResolution: { value: new THREE.Vector2(width, height) },
    uLift: { value: new THREE.Vector3(...LUT_PRESETS[0].lift) }, uGamma: { value: new THREE.Vector3(...LUT_PRESETS[0].gamma) }, uGain: { value: new THREE.Vector3(...LUT_PRESETS[0].gain) },
    uSat: { value: LUT_PRESETS[0].sat }, uContrast: { value: LUT_PRESETS[0].contrast },
  };
  compScene.add(new THREE.Mesh(quadGeo, new THREE.ShaderMaterial({
    uniforms: compUniforms, depthTest: false, depthWrite: false,
    vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0,1); }`,
    fragmentShader: `varying vec2 vUv; uniform sampler2D tScene; uniform sampler2D tBloom; uniform float uTime; uniform float uSpeed; uniform float uTurnVel; uniform float uExposure; uniform float uBloomStrength; uniform float uMotionBlur; uniform float uRTEnabled; uniform float uRTSteps; uniform vec2 uPlayerUV; uniform vec2 uResolution; uniform vec3 uLift; uniform vec3 uGamma; uniform vec3 uGain; uniform float uSat; uniform float uContrast;
      float hash(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
      vec3 aces(vec3 x){ return clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14),0.0,1.0); }
      vec3 traceStreetRT(vec2 uv, vec3 bc){ if(uv.y>0.56) return bc; float sm=smoothstep(0.56,0.28,uv.y), lum=dot(bc,vec3(0.2126,0.7152,0.0722)); float am=smoothstep(0.36,0.03,lum), pud=sin(uv.x*11.0+cos(uv.y*9.0-uTime*0.45)*1.1)*0.5+0.5; float wet=sm*am*mix(0.45,1.0,smoothstep(0.25,0.78,pud)); if(wet<0.01) return bc; float my=clamp(1.08-uv.y,0.02,0.98), wv=sin(uv.y*78.0+uTime*3.0)*0.00045, st=max(4.0,min(18.0,uRTSteps)); vec3 acc=vec3(0.0); float ws=0.0; for(int i=0;i<18;i++){ if(float(i)>=st) break; float t=float(i)/max(1.0,st-1.0), w=exp(-t*2.1); acc+=texture2D(tScene,vec2(clamp(uv.x+wv,0.01,0.99),clamp(mix(my,0.60,t*0.24)+wv,0.02,0.98))).rgb*w; ws+=w; } float fr=0.20+0.80*pow(1.0-clamp((0.56-uv.y)/0.56,0.0,1.0),2.0); return mix(bc,bc*0.72+(acc/max(0.001,ws))*1.04,wet*fr*0.72)*mix(0.76,1.0,smoothstep(0.015,0.09,length((uv-uPlayerUV)*vec2(1.5,2.8)))); }
      void main(){ vec2 dir=vUv-vec2(0.5,0.48); float rad=length(dir), ba=uMotionBlur*clamp((uSpeed*0.0038)*smoothstep(0.26,0.92,rad),0.0,0.011); vec2 sv=dir*ba+vec2(uTurnVel*0.0045*uMotionBlur,0.0); float ca=(0.0005+uSpeed*0.0007)*smoothstep(0.28,0.94,rad); vec3 col=vec3(0.0);
        if(uMotionBlur>0.01 && (ba>0.0003||abs(uTurnVel)>0.06)){ for(int i=0;i<6;i++){ vec2 suv=clamp(vUv+sv*((float(i)/5.0)-0.5)*2.0,0.001,0.999); if(i==0||i==5){ col.r+=texture2D(tScene,clamp(suv+dir*ca,0.001,0.999)).r; col.g+=texture2D(tScene,suv).g; col.b+=texture2D(tScene,clamp(suv-dir*ca,0.001,0.999)).b; } else col+=texture2D(tScene,suv).rgb; } col/=6.0; }
        else { col.r=texture2D(tScene,clamp(vUv+dir*ca,0.001,0.999)).r; col.g=texture2D(tScene,vUv).g; col.b=texture2D(tScene,clamp(vUv-dir*ca,0.001,0.999)).b; }
        if(uRTEnabled>0.5) col=traceStreetRT(vUv,col);
        col=aces((col+texture2D(tBloom,vUv).rgb*uBloomStrength)*uExposure);
        col=pow(max(vec3(0.0001),max(vec3(0.0),col+uLift*0.45*(1.0-col))),vec3(1.0)/max(vec3(0.2),uGamma))*uGain;
        col=max(vec3(0.0),(mix(vec3(dot(col,vec3(0.2126,0.7152,0.0722))),col,uSat)-0.5)*uContrast+0.5)*(1.0-smoothstep(0.50,1.02,rad)*0.26);
        gl_FragColor=vec4(pow(clamp(col+(hash(vUv*uResolution+fract(uTime*11.3))-0.5)*0.002,0.0,1.0),vec3(1.0/2.2)),1.0); }`,
  })));
  return {
    uniforms: compUniforms,
    resize(w, h) { sceneRT.dispose(); bRT1.dispose(); bRT2.dispose(); sceneRT = makeRT(w, h); bRT1 = makeRT(w * 0.4, h * 0.4); bRT2 = makeRT(w * 0.4, h * 0.4); brightMat.uniforms.tScene.value = compUniforms.tScene.value = sceneRT.texture; compUniforms.tBloom.value = bRT1.texture; compUniforms.uResolution.value.set(w, h); },
    applyPreset(p) { compUniforms.uLift.value.set(...p.lift); compUniforms.uGamma.value.set(...p.gamma); compUniforms.uGain.value.set(...p.gain); compUniforms.uSat.value = p.sat; compUniforms.uContrast.value = p.contrast; },
    render(origRender, scene, camera) {
      renderer.setRenderTarget(sceneRT); renderer.clear(); origRender.call(renderer, scene, camera);
      renderer.setRenderTarget(bRT1); origRender.call(renderer, brightScene, quadCam);
      blurMat.uniforms.tInput.value = bRT1.texture; blurMat.uniforms.uDir.value.set(1.5/Math.max(1,bRT1.width), 0); renderer.setRenderTarget(bRT2); origRender.call(renderer, blurScene, quadCam);
      blurMat.uniforms.tInput.value = bRT2.texture; blurMat.uniforms.uDir.value.set(0, 1.5/Math.max(1,bRT1.height)); renderer.setRenderTarget(bRT1); origRender.call(renderer, blurScene, quadCam);
      blurMat.uniforms.tInput.value = bRT1.texture; blurMat.uniforms.uDir.value.set(2.4/Math.max(1,bRT1.width), 0); renderer.setRenderTarget(bRT2); origRender.call(renderer, blurScene, quadCam);
      blurMat.uniforms.tInput.value = bRT2.texture; blurMat.uniforms.uDir.value.set(0, 2.4/Math.max(1,bRT1.height)); renderer.setRenderTarget(bRT1); origRender.call(renderer, blurScene, quadCam);
      renderer.setRenderTarget(null); origRender.call(renderer, compScene, quadCam);
    },
  };
}

if (window.THREE && window.THREE.WebGLRenderer) {
  const OrigWebGLRenderer = window.THREE.WebGLRenderer;
  function WrappedWebGLRenderer(...ctorArgs) {
    const inst = new OrigWebGLRenderer(...ctorArgs), origRender = inst.render.bind(inst); let state = null;
    inst.render = function (scene, camera) {
      if (!scene || !camera || !scene.isScene || inst.getRenderTarget() !== null) return origRender(scene, camera);
      if (!state) {
        const gl = inst.getContext(), gpuInfo = detectGPU(gl);
        scene.environment = buildCityEnvMap(inst); camera.far = 1100; camera.updateProjectionMatrix();
        const pbr = createPBRTextures(gpuInfo.maxAniso), geo = buildGeometryCache();
        const sky = createAtmosphereSkyDome(560); scene.add(sky.mesh);
        const rain = createGPURainSystem(gpuInfo.tier === 'low' ? 900 : 1600); scene.add(rain.points);
        const bursts = createGPUBurstPool(512); scene.add(bursts.points);
        const city = rebuildCyberCity(scene, gpuInfo.maxAniso, pbr, geo);
        const post = createPostPipeline(inst, gl.drawingBufferWidth || 900, gl.drawingBufferHeight || 500, gpuInfo);
        const syncList = [], counts = { vehicles: 0, characters: 0, choppers: 0 };
        let rtMode = 'auto', motionBlurOn = true, lutIdx = 0, lastScanFrame = -10, frameIdx = 0;
        const rtBtn = document.getElementById('gfx-rt-btn'), blurBtn = document.getElementById('gfx-blur-btn'), lutBtn = document.getElementById('gfx-lut-btn'), gpuPill = document.getElementById('gfx-gpu-pill'), qualSel = document.getElementById('gfx-quality');
        const isRTOn = () => { const q = qualSel ? qualSel.value : 'normal'; if (q === 'pixelated') return false; if (q === 'rt' || q === 'ptt') return true; return rtMode === 'auto' ? Boolean(gpuInfo.rtCapable) : rtMode === 'on'; };
        function syncControls() {
          const rtOn = isRTOn(), lut = LUT_PRESETS[lutIdx], q = qualSel ? qualSel.value : 'normal';
          post.applyPreset(lut); post.uniforms.uRTEnabled.value = rtOn ? 1 : 0; post.uniforms.uMotionBlur.value = motionBlurOn ? 1 : 0;
          post.uniforms.uExposure.value = q === 'ptt' ? 1.40 : (q === 'rt' ? 1.32 : 1.26); post.uniforms.uRTSteps.value = q === 'ptt' ? 18 : (gpuInfo.rtSteps || 12);
          sky.uniforms.uZenith.value.setRGB(...lut.skyZenith); sky.uniforms.uHorizon.value.setRGB(...lut.skyHorizon); sky.uniforms.uSunColor.value.setRGB(...lut.sunColor);
          if (scene.fog) scene.fog.color.setHex(lut.fogHex);
          if (gpuPill) { gpuPill.textContent = gpuInfo.shortName + (gpuInfo.hasWebGPU ? ' · WGPU' : ''); gpuPill.classList.toggle('hw-on', gpuInfo.rtCapable); gpuPill.title = `GPU: ${gpuInfo.rawRenderer}\nTier: ${gpuInfo.tier.toUpperCase()} | WebGPU: ${gpuInfo.hasWebGPU ? 'ano' : 'ne'}\nPBR Rework v5: lofted sculpted vehicles, bikes+riders, characters, chopper, gooseneck lamps, organic trees, hazard barrels & liquid RT-Hybrid.`; }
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
          for (const c of args) if (c && c.isMesh && c.geometry && c.geometry.type === 'BoxGeometry' && c.geometry.parameters && Math.abs(c.geometry.parameters.width - 0.38) < 0.03) bursts.spawn(c.position.x, c.position.y, c.position.z, (c.material && c.material.color) ? c.material.color.getHex() : 0xffbe0b, 10);
          return origAdd.apply(this, args);
        };
        state = {
          gl, pbr, geo, sky, rain, bursts, city, post, qualSel, syncList, counts, prevPos: camera.position.clone(), prevYaw: camera.rotation.y,
          lastW: gl.drawingBufferWidth || 900, lastH: gl.drawingBufferHeight || 500, lastTime: performance.now(),
          tick: () => frameIdx++,
          needScan: () => { if (frameIdx - lastScanFrame >= 10 || frameIdx <= 3) { lastScanFrame = frameIdx; return true; } return false; },
          getDebug: () => ({ rework: 'v5.1-lofted-pbr-models', gpuInfo: { shortName: gpuInfo.shortName, tier: gpuInfo.tier, rtCapable: gpuInfo.rtCapable, hasWebGPU: gpuInfo.hasWebGPU, isSoftware: gpuInfo.isSoftware }, rtMode, rtEnabled: isRTOn(), motionBlur: motionBlurOn, lut: LUT_PRESETS[lutIdx].id, quality: qualSel ? qualSel.value : 'normal', pbrMeshes: Object.assign({}, counts), city: { buildings: city.buildingsCount, ramps: city.rampsCount, trees: city.treesCount, lamps: city.lampsCount, barrels: city.barrelsCount, garages: city.garagesCount, hasRoad: city.hasRoad } }),
        };
        Object.defineProperty(window, '__CYBER_THEFT_DEBUG', { get: () => state.getDebug() });
      }
      const now = performance.now(), dt = Math.max(0.004, Math.min(0.1, (now - state.lastTime) / 1000)); state.lastTime = now;
      const tSec = now / 1000, q = state.qualSel ? state.qualSel.value : 'normal'; state.tick();
      if (state.needScan()) {
        for (const top of scene.children) {
          if (!top.isGroup || top.name === '__ct_mega_city') continue;
          if (!top.userData.__ct_scanned || top.children.length !== top.userData.__ct_len) {
            top.userData.__ct_scanned = true; top.userData.__ct_len = top.children.length;
            for (const ent of top.children) {
              if (!ent.isGroup || ent.userData.__pbrUpgraded) continue;
              if (upgradeVehicleGroup(ent, state.pbr, state.geo, state.syncList)) state.counts.vehicles++;
              else if (upgradeCharacterGroup(ent, state.pbr, state.geo)) state.counts.characters++;
              else if (upgradeChopperGroup(ent, state.pbr, state.geo)) state.counts.choppers++;
            }
          }
        }
      }
      for (const s of state.syncList) {
        if (s.type === 'paint' && s.src && s.dst) s.dst.color.copy(s.src.color);
        else if (s.type === 'siren' && s.srcL && s.dstL) { s.dstL.color.copy(s.srcL.color); s.dstR.color.copy(s.srcR.color); }
      }
      // Hide canopy/interior/rider head on the actively driven FPV vehicle so cockpit view is crystal clear
      for (const top of scene.children) {
        if (!top.isGroup || top.name === '__ct_mega_city') continue;
        for (const ent of top.children) {
          if (!ent.isGroup || !ent.userData || !ent.userData.__pbrUpgraded) continue;
          const rig = ent.getObjectByName('__pbr_veh_rig');
          if (!rig) continue;
          const fpvHide = Boolean(ent.userData.__isFPVCar);
          if (rig.userData.__fpvHidden !== fpvHide) {
            rig.userData.__fpvHidden = fpvHide;
            const isBikeRig = rig.children.length > 14 && rig.children.some(o => o.isMesh && o.geometry && o.geometry.type === 'SphereGeometry' && Math.abs(o.position.y - 1.76) < 0.05);
            for (const ch of rig.children) {
              if (!ch.isMesh) continue;
              const isGlass = ch.material && ch.material === state.pbr.glassTintMat;
              const isInterior = ch.material && ch.material === state.pbr.interiorMat;
              const gType = ch.geometry && ch.geometry.type;
              const isRiderPart = isBikeRig && (
                (ch.position.y >= 1.28 && (gType === 'SphereGeometry' || gType === 'CapsuleGeometry' || gType === 'CylinderGeometry')) ||
                (ch.position.y >= 1.38 && gType === 'BoxGeometry')
              );
              if (isGlass || isInterior || isRiderPart) {
                ch.visible = !fpvHide;
              }
            }
          }
        }
      }
      if (q === 'pixelated') { state.rain.points.visible = state.bursts.points.visible = state.sky.mesh.visible = false; return origRender(scene, camera); }
      state.rain.points.visible = state.bursts.points.visible = state.sky.mesh.visible = true;
      const dw = state.gl.drawingBufferWidth || 900, dh = state.gl.drawingBufferHeight || 500;
      if (dw !== state.lastW || dh !== state.lastH) { state.lastW = dw; state.lastH = dh; state.post.resize(dw, dh); }
      state.post.uniforms.uSpeed.value = Math.min(1, (camera.position.distanceTo(state.prevPos) / dt) / 36);
      state.post.uniforms.uTurnVel.value = Math.max(-1, Math.min(1, (camera.rotation.y - state.prevYaw) / dt * 0.45));
      state.prevPos.copy(camera.position); state.prevYaw = camera.rotation.y;
      state.sky.mesh.position.set(camera.position.x, 0, camera.position.z); state.sky.uniforms.uTime.value = tSec;
      state.rain.uniforms.uTime.value = tSec; state.rain.uniforms.uCenter.value.copy(camera.position); state.rain.uniforms.uPixelRatio.value = Math.min(window.devicePixelRatio || 1, 1.75);
      state.bursts.uniforms.uTime.value = tSec; state.bursts.uniforms.uPixelRatio.value = Math.min(window.devicePixelRatio || 1, 1.75);
      state.city.update(tSec, dt); state.post.uniforms.uTime.value = tSec;
      state.post.render(origRender, scene, camera);
    };
    return inst;
  }
  WrappedWebGLRenderer.prototype = OrigWebGLRenderer.prototype; Object.setPrototypeOf(WrappedWebGLRenderer, OrigWebGLRenderer);
  window.THREE.WebGLRenderer = WrappedWebGLRenderer;
}
window.CyberTheftGFX = { LUT_PRESETS, detectGPU };
})();
