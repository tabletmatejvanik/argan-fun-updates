// Voxotron: Fast Tunnel — PBR Materials, Hyperspace Portal, GPU Particles & RT-Hybrid Post (vx1)
(function () {
  'use strict';

  const LUT_PRESETS = [
    { id: 'cyber',  label: 'CYBER',   lift: [0.000, 0.008, 0.020], gamma: [1.02, 1.03, 1.06], gain: [1.04, 1.04, 1.12], sat: 1.16, contrast: 1.07 },
    { id: 'blade',  label: 'BLADE',   lift: [0.008, 0.010, 0.018], gamma: [1.06, 1.00, 0.94], gain: [1.14, 0.97, 0.86], sat: 1.14, contrast: 1.10 },
    { id: 'sunset', label: 'OUTRUN',  lift: [0.016, 0.004, 0.026], gamma: [1.06, 0.96, 1.05], gain: [1.12, 0.92, 1.14], sat: 1.24, contrast: 1.09 },
    { id: 'matrix', label: 'EMERALD', lift: [0.000, 0.016, 0.008], gamma: [0.94, 1.06, 0.96], gain: [0.90, 1.14, 0.98], sat: 1.14, contrast: 1.08 }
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
    let adrenoGen = 0;
    const am = low.match(/adreno[^\d]*(\d{3,4})/);
    if (am) adrenoGen = parseInt(am[1], 10) || 0;
    let shortName = 'WebGL', rtCapable = false, tier = 'medium';
    if (isSW) { shortName = 'SW'; rtCapable = false; tier = 'low'; }
    else if (isNvidia) {
      const m = raw.match(/(RTX\s*\d{3,4}\s*(?:Ti|SUPER)?|GTX\s*\d{3,4}\s*(?:Ti)?)/i);
      shortName = m ? m[1].replace(/\s+/g, ' ').toUpperCase() : 'NVIDIA';
      rtCapable = true; tier = /rtx/i.test(low) ? 'ultra' : 'high';
    } else if (isArc) {
      const m = raw.match(/(Arc\s*[AB]?\d{3,4}\w?)/i);
      shortName = m ? 'Intel ' + m[1] : 'Intel Arc';
      rtCapable = true; tier = /arc/i.test(low) ? 'ultra' : 'high';
    } else if (isAdreno) {
      shortName = adrenoGen ? `Adreno ${adrenoGen}` : 'Adreno';
      rtCapable = adrenoGen === 0 || adrenoGen >= 640;
      tier = adrenoGen >= 730 ? 'ultra' : (adrenoGen >= 640 ? 'high' : 'medium');
    } else if (isAmd) {
      const m = raw.match(/(RX\s*\d{4}\s*(?:XT|XTX)?)/i);
      shortName = m ? 'AMD ' + m[1] : 'AMD Radeon';
      rtCapable = true; tier = /rx\s*[6789]\d{3}/i.test(low) ? 'ultra' : 'high';
    } else if (isApple) {
      const m = raw.match(/(Apple\s*M\d\w*|Apple\s*GPU)/i);
      shortName = m ? m[1] : 'Apple GPU';
      rtCapable = true; tier = /m[234]/i.test(low) ? 'ultra' : 'high';
    } else {
      shortName = raw.replace(/ANGLE\s*\(|\)/gi, '').slice(0, 16).trim() || 'GPU';
    }
    const hasWebGPU = Boolean(typeof navigator !== 'undefined' && navigator.gpu);
    let maxAniso = 1;
    try {
      const ext = gl.getExtension('EXT_texture_filter_anisotropic');
      if (ext) maxAniso = Math.min(8, gl.getParameter(ext.MAX_TEXTURE_MAX_ANISOTROPY_EXT) || 4);
    } catch (_) {}
    return { raw, shortName, rtCapable, tier, hasWebGPU, isSW, maxAniso, rtSteps: tier === 'ultra' ? 14 : (tier === 'high' ? 10 : 6) };
  }

  function hash2(x, y) {
    const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
    return s - Math.floor(s);
  }

  function setSRGB(tex) {
    if (THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  function heightToNormal(hData, S, strength) {
    const c = document.createElement('canvas');
    c.width = c.height = S;
    const ctx = c.getContext('2d');
    const img = ctx.createImageData(S, S);
    const d = img.data;
    for (let y = 0; y < S; y++) {
      const ym = (y - 1 + S) % S, yp = (y + 1) % S;
      for (let x = 0; x < S; x++) {
        const xm = (x - 1 + S) % S, xp = (x + 1) % S;
        const dx = (hData[y * S + xp] - hData[y * S + xm]) * strength;
        const dy = (hData[yp * S + x] - hData[ym * S + x]) * strength;
        const len = Math.hypot(dx, dy, 1);
        const i = (y * S + x) * 4;
        d[i] = Math.round(((-dx / len) * 0.5 + 0.5) * 255);
        d[i + 1] = Math.round(((-dy / len) * 0.5 + 0.5) * 255);
        d[i + 2] = Math.round(((1 / len) * 0.5 + 0.5) * 255);
        d[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    return new THREE.CanvasTexture(c);
  }

  function createPBRSet(aniso) {
    const S = 256;

    // 1. Tunnel armor panel PBR (beveled carbon-titanium hull plates + micro grain + seam rivets)
    const wCol = document.createElement('canvas');
    const wRough = document.createElement('canvas');
    wCol.width = wCol.height = wRough.width = wRough.height = S;
    const wc = wCol.getContext('2d'), wr = wRough.getContext('2d');
    const wH = new Float32Array(S * S);

    wc.fillStyle = '#c6d0e0';
    wc.fillRect(0, 0, S, S);
    wr.fillStyle = '#686868';
    wr.fillRect(0, 0, S, S);

    // Sub-panel grid & bevel seams
    wc.strokeStyle = '#6c7a94';
    wc.lineWidth = 6;
    wc.strokeRect(4, 4, S - 8, S - 8);
    wc.strokeStyle = '#8b99b2';
    wc.lineWidth = 3;
    wc.beginPath();
    wc.moveTo(0, S / 2); wc.lineTo(S, S / 2);
    wc.moveTo(S / 2, 0); wc.lineTo(S / 2, S);
    wc.stroke();
    wr.strokeStyle = '#b4b4b4';
    wr.lineWidth = 8;
    wr.strokeRect(4, 4, S - 8, S - 8);

    // Brushed metallic grain + subtle hex accents + rivets
    for (let y = 0; y < S; y++) {
      const streak = (hash2(y * 0.37, 2.1) - 0.5) * 0.14;
      for (let x = 0; x < S; x++) {
        const edge = Math.min(x, S - 1 - x, y, S - 1 - y);
        const midSeam = Math.min(Math.abs(x - S / 2), Math.abs(y - S / 2));
        const bevel = edge < 10 ? edge / 10 : (midSeam < 5 ? 0.55 + (midSeam / 5) * 0.45 : 1.0);
        wH[y * S + x] = bevel * (0.88 + streak + (hash2(x, y) - 0.5) * 0.08);
      }
    }
    wc.fillStyle = '#dce6f5';
    for (const [rx, ry] of [[20, 20], [S - 20, 20], [20, S - 20], [S - 20, S - 20], [S / 2 - 16, S / 2 - 16], [S / 2 + 16, S / 2 + 16]]) {
      wc.beginPath(); wc.arc(rx, ry, 5, 0, Math.PI * 2); wc.fill();
      wH[ry * S + rx] = 1.25;
    }

    const wallMap = setSRGB(new THREE.CanvasTexture(wCol));
    const wallRough = new THREE.CanvasTexture(wRough);
    const wallNorm = heightToNormal(wH, S, 2.4);
    [wallMap, wallRough, wallNorm].forEach(t => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = aniso; });

    // 2. Solid armored obstacle block (dark X-braced titanium crate with hazard rim)
    const sCol = document.createElement('canvas');
    sCol.width = sCol.height = S;
    const sc = sCol.getContext('2d');
    const sH = new Float32Array(S * S);
    sc.fillStyle = '#d4d8e4'; sc.fillRect(0, 0, S, S);
    sc.strokeStyle = '#334155'; sc.lineWidth = 24; sc.strokeRect(12, 12, S - 24, S - 24);
    sc.strokeStyle = '#475569'; sc.lineWidth = 18;
    sc.beginPath(); sc.moveTo(28, 28); sc.lineTo(S - 28, S - 28); sc.moveTo(S - 28, 28); sc.lineTo(28, S - 28); sc.stroke();
    sc.strokeStyle = '#ffffff'; sc.lineWidth = 5; sc.strokeRect(26, 26, S - 52, S - 52);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const b = Math.min(x, S - 1 - x, y, S - 1 - y);
      const d1 = Math.abs(x - y), d2 = Math.abs(x + y - S);
      sH[y * S + x] = (b < 24 || d1 < 12 || d2 < 12) ? 0.95 : 0.35 + (hash2(x, y) - 0.5) * 0.08;
    }
    const solidMap = setSRGB(new THREE.CanvasTexture(sCol));
    const solidNorm = heightToNormal(sH, S, 2.8);
    [solidMap, solidNorm].forEach(t => { t.anisotropy = aniso; });

    // 3. Destructible glowing chevron block (crisp crack/target core so players read "SHOOT ME!" instantly)
    const dCol = document.createElement('canvas');
    const dEm = document.createElement('canvas');
    dCol.width = dCol.height = dEm.width = dEm.height = S;
    const dc = dCol.getContext('2d'), de = dEm.getContext('2d');
    dc.fillStyle = '#451a03'; dc.fillRect(0, 0, S, S);
    de.fillStyle = '#180800'; de.fillRect(0, 0, S, S);
    // Diagonal hazard stripes border
    dc.fillStyle = '#fb923c'; de.fillStyle = '#ff9a2e';
    for (let i = -S; i < S * 2; i += 44) {
      dc.beginPath(); dc.moveTo(i, 0); dc.lineTo(i + 20, 0); dc.lineTo(i - 40, S); dc.lineTo(i - 60, S); dc.closePath(); dc.fill();
    }
    // Inner glowing energy core + crosshair
    dc.fillStyle = '#1c1008'; dc.fillRect(36, 36, S - 72, S - 72);
    de.fillStyle = '#ffb84d'; de.fillRect(58, 58, S - 116, S - 116);
    dc.strokeStyle = '#ffedd5'; dc.lineWidth = 10; dc.strokeRect(36, 36, S - 72, S - 72);
    dc.fillStyle = '#fff7ed';
    dc.beginPath(); dc.arc(S / 2, S / 2, 34, 0, Math.PI * 2); dc.fill();
    de.fillStyle = '#ffffff';
    de.beginPath(); de.arc(S / 2, S / 2, 30, 0, Math.PI * 2); de.fill();
    const destrMap = setSRGB(new THREE.CanvasTexture(dCol));
    const destrEm = setSRGB(new THREE.CanvasTexture(dEm));
    [destrMap, destrEm].forEach(t => { t.anisotropy = aniso; });

    return { wallMap, wallRough, wallNorm, solidMap, solidNorm, destrMap, destrEm };
  }

  function buildTunnelEnvMap(renderer) {
    const pmrem = new THREE.PMREMGenerator(renderer);
    const s = new THREE.Scene();
    s.background = new THREE.Color(0x0c1328);
    [
      { p: [0, 14, -10], s: [24, 1, 36], c: 0x38bdf8, k: 2.2 },
      { p: [0, -14, -10], s: [24, 1, 36], c: 0xf472b6, k: 1.6 },
      { p: [-14, 0, -10], s: [1, 20, 36], c: 0x22d3ee, k: 1.8 },
      { p: [14, 0, -10], s: [1, 20, 36], c: 0xa855f7, k: 1.9 },
      { p: [0, 0, -28], s: [20, 20, 1], c: 0xffffff, k: 2.4 }
    ].forEach(o => {
      const m = new THREE.Mesh(
        new THREE.BoxGeometry(...o.s),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(o.c).multiplyScalar(o.k) })
      );
      m.position.set(...o.p);
      s.add(m);
    });
    const rt = pmrem.fromScene(s, 0.04);
    pmrem.dispose();
    return rt.texture;
  }

  function createHyperspacePortal(radius = 8.4) {
    const uniforms = {
      uTime: { value: 0 },
      uAccent: { value: new THREE.Color(0x38bdf8) },
      uSecondary: { value: new THREE.Color(0xa855f7) },
      uBoost: { value: 0 }
    };
    const mesh = new THREE.Mesh(
      new THREE.CircleGeometry(radius, 48),
      new THREE.ShaderMaterial({
        uniforms, fog: false, depthWrite: false,
        vertexShader: `varying vec2 vUv; void main(){ vUv=uv*2.0-1.0; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
        fragmentShader: `varying vec2 vUv; uniform float uTime; uniform vec3 uAccent; uniform vec3 uSecondary; uniform float uBoost;
          void main(){
            float r = length(vUv);
            float a = atan(vUv.y, vUv.x);
            float swirl = sin(a * 6.0 - uTime * (3.0 + uBoost * 3.0) + r * 9.0) * 0.5 + 0.5;
            float rings = sin(r * 24.0 - uTime * (7.0 + uBoost * 8.0)) * 0.5 + 0.5;
            float core = exp(-r * 3.8);
            float rim = smoothstep(0.98, 0.55, r);
            vec3 col = mix(uSecondary * 0.48, uAccent * 1.15, swirl * 0.65 + rings * 0.35);
            col += vec3(0.45, 0.78, 1.0) * core * (0.58 + uBoost * 0.42);
            col *= rim;
            gl_FragColor = vec4(col, 1.0);
          }`
      })
    );
    mesh.position.set(0, 0, -112);
    return { mesh, uniforms };
  }

  function createGPUParticlePool(maxCount = 900) {
    const geo = new THREE.BufferGeometry();
    const o = new Float32Array(maxCount * 3);
    const v = new Float32Array(maxCount * 3);
    const c = new Float32Array(maxCount * 3);
    const b = new Float32Array(maxCount).fill(-100);
    const l = new Float32Array(maxCount).fill(0.5);
    const sz = new Float32Array(maxCount).fill(28);
    const aO = new THREE.BufferAttribute(o, 3);
    const aV = new THREE.BufferAttribute(v, 3);
    const aC = new THREE.BufferAttribute(c, 3);
    const aB = new THREE.BufferAttribute(b, 1);
    const aL = new THREE.BufferAttribute(l, 1);
    const aS = new THREE.BufferAttribute(sz, 1);
    geo.setAttribute('position', aO);
    geo.setAttribute('aVel', aV);
    geo.setAttribute('aColor', aC);
    geo.setAttribute('aBirth', aB);
    geo.setAttribute('aLife', aL);
    geo.setAttribute('aSize', aS);
    const uniforms = { uTime: { value: 0 }, uPixelRatio: { value: 1 } };
    const points = new THREE.Points(geo, new THREE.ShaderMaterial({
      uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `
        attribute vec3 aVel; attribute vec3 aColor; attribute float aBirth; attribute float aLife; attribute float aSize;
        varying vec3 vColor; varying float vAlpha;
        uniform float uTime; uniform float uPixelRatio;
        void main(){
          float age = uTime - aBirth;
          if (age < 0.0 || age > aLife) { gl_Position = vec4(2,2,2,1); gl_PointSize = 0.0; vAlpha = 0.0; vColor = aColor; return; }
          float t = age / aLife;
          vec3 p = position + aVel * age;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_PointSize = clamp((aSize * (1.0 - t * 0.55) * uPixelRatio) / max(0.8, -mv.z), 1.5, 42.0);
          vColor = aColor * (1.9 - t * 0.5);
          vAlpha = (1.0 - t) * (1.0 - t);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        varying vec3 vColor; varying float vAlpha;
        void main(){
          float d = length(gl_PointCoord - 0.5);
          if (d > 0.5) discard;
          gl_FragColor = vec4(vColor, pow(1.0 - d * 2.0, 1.7) * vAlpha);
        }`
    }));
    points.frustumCulled = false;
    let cur = 0;
    return {
      points, uniforms,
      burst(pos, hex, count = 24, spd = 14, life = 0.55, size = 34) {
        const col = new THREE.Color(hex), now = uniforms.uTime.value;
        for (let i = 0; i < count; i++) {
          const idx = cur; cur = (cur + 1) % maxCount;
          o[idx * 3] = pos.x + (Math.random() - 0.5) * 0.4;
          o[idx * 3 + 1] = pos.y + (Math.random() - 0.5) * 0.4;
          o[idx * 3 + 2] = pos.z + (Math.random() - 0.5) * 0.4;
          v[idx * 3] = (Math.random() - 0.5) * spd * 1.4;
          v[idx * 3 + 1] = (Math.random() - 0.5) * spd * 1.4;
          v[idx * 3 + 2] = (Math.random() - 0.5) * spd * 1.6;
          c[idx * 3] = col.r; c[idx * 3 + 1] = col.g; c[idx * 3 + 2] = col.b;
          b[idx] = now; l[idx] = life * (0.65 + Math.random() * 0.7); sz[idx] = size * (0.7 + Math.random() * 0.6);
        }
        aO.needsUpdate = aV.needsUpdate = aC.needsUpdate = aB.needsUpdate = aL.needsUpdate = aS.needsUpdate = true;
      },
      trail(x, y, z, vz, hex, size = 24) {
        const col = new THREE.Color(hex), now = uniforms.uTime.value;
        const idx = cur; cur = (cur + 1) % maxCount;
        o[idx * 3] = x + (Math.random() - 0.5) * 0.14;
        o[idx * 3 + 1] = y + (Math.random() - 0.5) * 0.14;
        o[idx * 3 + 2] = z;
        v[idx * 3] = (Math.random() - 0.5) * 1.2;
        v[idx * 3 + 1] = (Math.random() - 0.5) * 1.2;
        v[idx * 3 + 2] = vz;
        c[idx * 3] = col.r; c[idx * 3 + 1] = col.g; c[idx * 3 + 2] = col.b;
        b[idx] = now; l[idx] = 0.22; sz[idx] = size;
        aO.needsUpdate = aV.needsUpdate = aC.needsUpdate = aB.needsUpdate = aL.needsUpdate = aS.needsUpdate = true;
      }
    };
  }

  function createPostPipeline(renderer, width, height, gpuInfo) {
    const mk = (w, h) => new THREE.WebGLRenderTarget(Math.max(16, Math.round(w)), Math.max(16, Math.round(h)), {
      minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, format: THREE.RGBAFormat, depthBuffer: true, stencilBuffer: false
    });
    let sceneRT = mk(width, height), bRT1 = mk(width * 0.4, height * 0.4), bRT2 = mk(width * 0.4, height * 0.4);
    const quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const quadGeo = new THREE.PlaneGeometry(2, 2);

    const brightScene = new THREE.Scene();
    const brightMat = new THREE.ShaderMaterial({
      uniforms: { tScene: { value: sceneRT.texture }, uThreshold: { value: 0.74 } },
      vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0,1); }`,
      fragmentShader: `varying vec2 vUv; uniform sampler2D tScene; uniform float uThreshold; void main(){ vec3 c=texture2D(tScene,vUv).rgb; float lum=max(c.r,max(c.g,c.b))*0.72+dot(c,vec3(0.2126,0.7152,0.0722))*0.28; float s=clamp((lum-uThreshold)/0.28,0.0,1.0); gl_FragColor=vec4(c*s*s,1.0); }`,
      depthTest: false, depthWrite: false
    });
    brightScene.add(new THREE.Mesh(quadGeo, brightMat));

    const blurScene = new THREE.Scene();
    const blurMat = new THREE.ShaderMaterial({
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
      uExposure: { value: 1.12 }, uBloom: { value: 0.38 }, uMotionBlur: { value: 1.0 },
      uRTEnabled: { value: gpuInfo.rtCapable ? 1.0 : 0.0 }, uRTSteps: { value: gpuInfo.rtSteps || 10 },
      uHitFlash: { value: 0 }, uResolution: { value: new THREE.Vector2(width, height) },
      uLift: { value: new THREE.Vector3(...LUT_PRESETS[0].lift) },
      uGamma: { value: new THREE.Vector3(...LUT_PRESETS[0].gamma) },
      uGain: { value: new THREE.Vector3(...LUT_PRESETS[0].gain) },
      uSat: { value: LUT_PRESETS[0].sat }, uContrast: { value: LUT_PRESETS[0].contrast }
    };
    compScene.add(new THREE.Mesh(quadGeo, new THREE.ShaderMaterial({
      uniforms, depthTest: false, depthWrite: false,
      vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0,1); }`,
      fragmentShader: `varying vec2 vUv; uniform sampler2D tScene; uniform sampler2D tBloom; uniform float uTime; uniform float uSpeed; uniform float uTurnVel; uniform float uExposure; uniform float uBloom; uniform float uMotionBlur; uniform float uRTEnabled; uniform float uRTSteps; uniform float uHitFlash; uniform vec2 uResolution; uniform vec3 uLift; uniform vec3 uGamma; uniform vec3 uGain; uniform float uSat; uniform float uContrast;
        vec3 aces(vec3 x){ return clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14),0.0,1.0); }
        float hash(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
        vec3 tunnelRT(vec2 uv, vec3 bc){
          vec2 c = uv - 0.5; float r = length(c);
          float wallMask = smoothstep(0.28, 0.49, r) * smoothstep(0.45, 0.05, dot(bc, vec3(0.2126,0.7152,0.0722)));
          if (wallMask < 0.01) return bc;
          vec2 dir = normalize(c + 1e-5); float st = max(4.0, min(14.0, uRTSteps));
          vec3 acc = vec3(0.0); float ws = 0.0;
          for (int i = 0; i < 14; i++) {
            if (float(i) >= st) break;
            float t = float(i) / max(1.0, st - 1.0), w = exp(-t * 2.0);
            vec2 rv = clamp(vec2(0.5) - dir * (r * (0.25 + t * 0.55)), 0.02, 0.98);
            acc += texture2D(tScene, rv).rgb * w; ws += w;
          }
          float fr = 0.22 + 0.78 * pow(clamp(r * 1.45, 0.0, 1.0), 2.2);
          return mix(bc, bc * 0.80 + (acc / max(0.001, ws)) * 0.88, wallMask * fr * 0.52);
        }
        void main(){
          vec2 dir = vUv - vec2(0.5); float rad = length(dir);
          float ba = uMotionBlur * clamp((0.0018 + uSpeed * 0.0055) * smoothstep(0.20, 0.88, rad), 0.0, 0.012);
          vec2 sv = dir * ba + vec2(-dir.y, dir.x) * (uTurnVel * 0.003 * uMotionBlur);
          float ca = (0.0004 + uSpeed * 0.0011) * smoothstep(0.26, 0.92, rad);
          vec3 col = vec3(0.0);
          if (uMotionBlur > 0.01 && (ba > 0.0003 || abs(uTurnVel) > 0.04)) {
            for (int i = 0; i < 6; i++) {
              vec2 suv = clamp(vUv + sv * ((float(i) / 5.0) - 0.5) * 2.0, 0.001, 0.999);
              if (i == 0 || i == 5) {
                col.r += texture2D(tScene, clamp(suv + dir * ca, 0.001, 0.999)).r;
                col.g += texture2D(tScene, suv).g;
                col.b += texture2D(tScene, clamp(suv - dir * ca, 0.001, 0.999)).b;
              } else col += texture2D(tScene, suv).rgb;
            }
            col /= 6.0;
          } else {
            col.r = texture2D(tScene, clamp(vUv + dir * ca, 0.001, 0.999)).r;
            col.g = texture2D(tScene, vUv).g;
            col.b = texture2D(tScene, clamp(vUv - dir * ca, 0.001, 0.999)).b;
          }
          if (uRTEnabled > 0.5) col = tunnelRT(vUv, col);
          col = aces((col + texture2D(tBloom, vUv).rgb * uBloom) * uExposure);
          col = pow(max(vec3(0.0001), max(vec3(0.0), col + uLift * 0.45 * (1.0 - col))), vec3(1.0) / max(vec3(0.2), uGamma)) * uGain;
          col = max(vec3(0.0), (mix(vec3(dot(col, vec3(0.2126,0.7152,0.0722))), col, uSat) - 0.5) * uContrast + 0.5);
          col *= (1.0 - smoothstep(0.46, 0.98, rad) * 0.28);
          col = mix(col, vec3(1.0, 0.16, 0.24), clamp(uHitFlash * smoothstep(0.18, 0.82, rad), 0.0, 0.65));
          gl_FragColor = vec4(pow(clamp(col + (hash(vUv * uResolution + fract(uTime * 11.3)) - 0.5) * 0.002, 0.0, 1.0), vec3(1.0 / 2.2)), 1.0);
        }`
    })));

    return {
      uniforms,
      resize(w, h) {
        sceneRT.dispose(); bRT1.dispose(); bRT2.dispose();
        sceneRT = mk(w, h); bRT1 = mk(w * 0.4, h * 0.4); bRT2 = mk(w * 0.4, h * 0.4);
        brightMat.uniforms.tScene.value = uniforms.tScene.value = sceneRT.texture;
        uniforms.tBloom.value = bRT1.texture;
        uniforms.uResolution.value.set(w, h);
      },
      applyPreset(p) {
        uniforms.uLift.value.set(...p.lift);
        uniforms.uGamma.value.set(...p.gamma);
        uniforms.uGain.value.set(...p.gain);
        uniforms.uSat.value = p.sat;
        uniforms.uContrast.value = p.contrast;
      },
      render(scene, camera) {
        renderer.setRenderTarget(sceneRT); renderer.clear(); renderer.render(scene, camera);
        renderer.setRenderTarget(bRT1); renderer.render(brightScene, quadCam);
        blurMat.uniforms.tInput.value = bRT1.texture; blurMat.uniforms.uDir.value.set(1.5 / Math.max(1, bRT1.width), 0);
        renderer.setRenderTarget(bRT2); renderer.render(blurScene, quadCam);
        blurMat.uniforms.tInput.value = bRT2.texture; blurMat.uniforms.uDir.value.set(0, 1.5 / Math.max(1, bRT1.height));
        renderer.setRenderTarget(bRT1); renderer.render(blurScene, quadCam);
        renderer.setRenderTarget(null); renderer.render(compScene, quadCam);
      }
    };
  }

  window.VoxotronGFX = {
    LUT_PRESETS,
    detectGPU,
    createPBRSet,
    buildTunnelEnvMap,
    createHyperspacePortal,
    createGPUParticlePool,
    createPostPipeline
  };
})();
