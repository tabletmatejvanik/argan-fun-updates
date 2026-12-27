// Xonolite Royale — Full Fortnite-like 3D Battle Royale Engine (Single + P2P Multiplayer)
(function () {
  'use strict';
  const GFX = window.XonoliteBRGFX;
  const TER = window.XonoliteBRTerrain;
  const NET = window.XonoliteBRNet;

  const RARITIES = [
    { name: 'Common',    col: '#9ca3af', hex: 0x9ca3af, mul: 1.00 },
    { name: 'Uncommon',  col: '#22c55e', hex: 0x22c55e, mul: 1.15 },
    { name: 'Rare',      col: '#38bdf8', hex: 0x38bdf8, mul: 1.30 },
    { name: 'Epic',      col: '#a855f7', hex: 0xa855f7, mul: 1.48 },
    { name: 'Legendary', col: '#facc15', hex: 0xfacc15, mul: 1.68 }
  ];

  const WPN_DEFS = {
    pickaxe: { name: 'Krum',   icon: '⛏️', cd: 0.42, dmg: 22, range: 4.5, pellets: 1, spread: 0.0,   auto: true },
    ar:      { name: 'AR',     icon: '🔫', cd: 0.14, dmg: 22, range: 135, pellets: 1, spread: 0.018, auto: true },
    shotgun: { name: 'Pump',   icon: '💥', cd: 0.82, dmg: 13, range: 36,  pellets: 6, spread: 0.085, auto: false },
    smg:     { name: 'SMG',    icon: '⚡', cd: 0.075, dmg: 14, range: 65, pellets: 1, spread: 0.042, auto: true },
    sniper:  { name: 'Sniper', icon: '🎯', cd: 1.15, dmg: 78, range: 200, pellets: 1, spread: 0.002, auto: false }
  };

  // Procedural WebAudio SFX
  const SFX = {
    ctx: null,
    init() { if (!this.ctx) { const AC = window.AudioContext || window.webkitAudioContext; if (AC) this.ctx = new AC(); } if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume(); },
    play(t) {
      if (!this.ctx) return;
      const now = this.ctx.currentTime, o = this.ctx.createOscillator(), g = this.ctx.createGain();
      o.connect(g); g.connect(this.ctx.destination);
      if (t === 'ar' || t === 'smg') { o.type = 'sawtooth'; o.frequency.setValueAtTime(t === 'smg' ? 280 : 195, now); o.frequency.exponentialRampToValueAtTime(48, now + 0.09); g.gain.setValueAtTime(0.08, now); g.gain.exponentialRampToValueAtTime(0.001, now + 0.09); o.start(now); o.stop(now + 0.09); }
      else if (t === 'shotgun') { o.type = 'sawtooth'; o.frequency.setValueAtTime(140, now); o.frequency.exponentialRampToValueAtTime(28, now + 0.22); g.gain.setValueAtTime(0.16, now); g.gain.exponentialRampToValueAtTime(0.001, now + 0.22); o.start(now); o.stop(now + 0.22); }
      else if (t === 'sniper') { o.type = 'square'; o.frequency.setValueAtTime(340, now); o.frequency.exponentialRampToValueAtTime(32, now + 0.28); g.gain.setValueAtTime(0.18, now); g.gain.exponentialRampToValueAtTime(0.001, now + 0.28); o.start(now); o.stop(now + 0.28); }
      else if (t === 'pickaxe') { o.type = 'triangle'; o.frequency.setValueAtTime(360, now); o.frequency.exponentialRampToValueAtTime(110, now + 0.07); g.gain.setValueAtTime(0.09, now); g.gain.exponentialRampToValueAtTime(0.001, now + 0.07); o.start(now); o.stop(now + 0.07); }
      else if (t === 'build') { o.type = 'triangle'; o.frequency.setValueAtTime(220, now); o.frequency.exponentialRampToValueAtTime(520, now + 0.06); g.gain.setValueAtTime(0.08, now); g.gain.exponentialRampToValueAtTime(0.001, now + 0.07); o.start(now); o.stop(now + 0.07); }
      else if (t === 'chest') { o.type = 'sine'; o.frequency.setValueAtTime(523, now); o.frequency.setValueAtTime(659, now + 0.07); o.frequency.setValueAtTime(784, now + 0.14); o.frequency.setValueAtTime(1046, now + 0.21); g.gain.setValueAtTime(0.10, now); g.gain.exponentialRampToValueAtTime(0.001, now + 0.34); o.start(now); o.stop(now + 0.34); }
      else if (t === 'hit') { o.type = 'square'; o.frequency.setValueAtTime(880, now); o.frequency.exponentialRampToValueAtTime(440, now + 0.05); g.gain.setValueAtTime(0.06, now); g.gain.exponentialRampToValueAtTime(0.001, now + 0.05); o.start(now); o.stop(now + 0.05); }
      else if (t === 'win') { o.type = 'triangle'; [523, 659, 784, 1046].forEach((f, i) => o.frequency.setValueAtTime(f, now + i * 0.12)); g.gain.setValueAtTime(0.13, now); g.gain.exponentialRampToValueAtTime(0.001, now + 0.65); o.start(now); o.stop(now + 0.65); }
    }
  };

  // DOM refs
  const glCanvas = document.getElementById('gl-canvas');
  const hudCanvas = document.getElementById('hud-canvas');
  const hctx = hudCanvas.getContext('2d');
  const miniCanvas = document.getElementById('minimap');
  const mctx = miniCanvas.getContext('2d');
  const overlay = document.getElementById('overlay');
  const ovTitle = document.getElementById('ov-title');
  const ovSub = document.getElementById('ov-sub');
  const netStatus = document.getElementById('net-status');
  const interactEl = document.getElementById('interact-prompt');
  const killFeedEl = document.getElementById('kill-feed');

  function resizeHud() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    hudCanvas.width = Math.round(window.innerWidth * dpr);
    hudCanvas.height = Math.round(window.innerHeight * dpr);
    hctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  resizeHud();

  // Three.js Renderer + Scene + Atmosphere + Post
  const renderer = new THREE.WebGLRenderer({ canvas: glCanvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  const gl = renderer.getContext();
  const gpuInfo = GFX.detectGPU(gl);
  const pbr = GFX.createPBRLibrary(gpuInfo.maxAniso);
  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(GFX.LUT_PRESETS[0].fog, 0.0038);
  const camera = new THREE.PerspectiveCamera(72, window.innerWidth / window.innerHeight, 0.15, 620);
  scene.add(camera);

  const sky = GFX.createSkyDome(520); scene.add(sky.mesh);
  const ocean = GFX.createOceanPlane(820); scene.add(ocean.mesh);
  const ambientFX = GFX.createAmbientParticles(1200); scene.add(ambientFX.points);
  const gpuFX = GFX.createGPUParticlePool(1400); scene.add(gpuFX.points);
  scene.environment = GFX.buildSkyEnvMap(renderer, GFX.LUT_PRESETS[0]);

  const hemi = new THREE.HemisphereLight(0xc2e2ff, 0x3b5230, 0.92); scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff3d6, 1.85);
  sun.position.set(85, 110, -75); sun.castShadow = true;
  sun.shadow.mapSize.width = 2048; sun.shadow.mapSize.height = 2048;
  sun.shadow.camera.near = 20; sun.shadow.camera.far = 280;
  sun.shadow.camera.left = -95; sun.shadow.camera.right = 95;
  sun.shadow.camera.top = 95; sun.shadow.camera.bottom = -95;
  sun.shadow.bias = -0.0005;
  scene.add(sun); scene.add(sun.target);

  const post = GFX.createPostPipeline(renderer, gl.drawingBufferWidth || window.innerWidth, gl.drawingBufferHeight || window.innerHeight, gpuInfo);

  // Storm Wall Cylinder (purple glowing barrier)
  const stormMat = new THREE.ShaderMaterial({
    transparent: true, side: THREE.DoubleSide, depthWrite: false,
    uniforms: { uTime: { value: 0 } },
    vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
    fragmentShader: `varying vec2 vUv; uniform float uTime; void main(){
      float wave = sin(vUv.x * 48.0 + uTime * 1.4) * sin(vUv.y * 12.0 - uTime * 2.2) * 0.5 + 0.5;
      float band = 0.25 + 0.35 * wave + smoothstep(0.08, 0.0, vUv.y) * 0.35;
      gl_FragColor = vec4(0.62, 0.16, 0.95, band * 0.42);
    }`
  });
  const stormMesh = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 80, 48, 1, true), stormMat);
  stormMesh.position.y = 32; scene.add(stormMesh);

  // FPV weapon viewmodel attached to camera
  const fpvWeapon = new THREE.Group();
  const fpvBody = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.088, 0.38), new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.78, roughness: 0.28 }));
  const fpvSightBase = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.036, 0.11), new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.85, roughness: 0.25 }));
  fpvSightBase.position.set(0, 0.058, -0.02);
  const fpvSightGlass = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.026, 0.01), new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.55 }));
  fpvSightGlass.position.set(0, 0.072, -0.06);
  const fpvBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.020, 0.34, 10), new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.88, roughness: 0.22 }));
  fpvBarrel.rotation.x = Math.PI * 0.5; fpvBarrel.position.set(0, 0.024, -0.30);
  const fpvAccentMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
  const fpvStrip = new THREE.Mesh(new THREE.BoxGeometry(0.082, 0.012, 0.22), fpvAccentMat); fpvStrip.position.set(0, 0.02, -0.02);
  const fpvFlash = new THREE.Mesh(new THREE.SphereGeometry(0.075, 8, 6), new THREE.MeshBasicMaterial({ color: 0xfef08a })); fpvFlash.position.set(0, 0.024, -0.49); fpvFlash.visible = false;
  fpvWeapon.add(fpvBody, fpvSightBase, fpvSightGlass, fpvBarrel, fpvStrip, fpvFlash);
  fpvWeapon.position.set(0.26, -0.21, -0.42);
  fpvWeapon.visible = false;
  camera.add(fpvWeapon);

  // Build Ghost Hologram Preview (Fortnite snap placement!)
  const GRID = 4.0, WALL_H = 3.6;
  const ghostMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.42, side: THREE.DoubleSide, depthWrite: false });
  const ghostGroup = new THREE.Group(); ghostGroup.visible = false; scene.add(ghostGroup);
  const ghostWall = new THREE.Mesh(new THREE.BoxGeometry(GRID, WALL_H, 0.26), ghostMat);
  const ghostFloor = new THREE.Mesh(new THREE.BoxGeometry(GRID, 0.22, GRID), ghostMat);
  const ghostRamp = new THREE.Mesh(new THREE.BoxGeometry(GRID, 0.24, Math.hypot(GRID, WALL_H)), ghostMat);
  ghostRamp.rotation.x = -Math.atan2(WALL_H, GRID);
  const ghostCone = new THREE.Mesh(new THREE.ConeGeometry(GRID * 0.72, WALL_H * 0.75, 4), ghostMat);
  ghostCone.rotation.y = Math.PI * 0.25;
  ghostGroup.add(ghostWall, ghostFloor, ghostRamp, ghostCone);

  // Realistic Articulated Tactical Soldier / Hero Avatar (boots, kneepads, plate carrier, pouches, Ops-Core helmet + NVG mount + headset, reflective visor, backpack w/ antenna & LED, multi-part rifle!)
  function createAvatar(shirtHex, skinHex = 0xe8b48c) {
    const g = new THREE.Group();
    const jacket = new THREE.MeshStandardMaterial({ color: shirtHex, roughness: 0.68, metalness: 0.08 });
    const pants = new THREE.MeshStandardMaterial({ color: 0x263142, roughness: 0.80, metalness: 0.06 });
    const armor = new THREE.MeshStandardMaterial({ color: 0x1b222e, roughness: 0.46, metalness: 0.48 });
    const gear = new THREE.MeshStandardMaterial({ color: 0x3b352c, roughness: 0.78, metalness: 0.14 });
    const bootMat = new THREE.MeshStandardMaterial({ color: 0x171412, roughness: 0.62, metalness: 0.15 });
    const skin = new THREE.MeshStandardMaterial({ color: skinHex, roughness: 0.58, metalness: 0.02 });
    const visor = new THREE.MeshPhysicalMaterial({ color: 0x0b1628, roughness: 0.08, metalness: 0.88, clearcoat: 1.0, clearcoatRoughness: 0.05 });
    const steel = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.30, metalness: 0.84 });
    const ledMat = new THREE.MeshBasicMaterial({ color: shirtHex === 0x0284c7 ? 0x38bdf8 : (shirtHex === 0x22c55e ? 0x4ade80 : 0xff3b5c) });

    function makeLeg(sideX) {
      const hip = new THREE.Group(); hip.position.set(sideX, 0.88, 0);
      const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.118, 0.102, 0.40, 10), pants); thigh.position.set(0, -0.20, 0); thigh.castShadow = true;
      const knee = new THREE.Mesh(new THREE.BoxGeometry(0.135, 0.13, 0.11), armor); knee.position.set(0, -0.40, 0.078); knee.castShadow = true;
      const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.098, 0.084, 0.34, 10), pants); shin.position.set(0, -0.57, 0); shin.castShadow = true;
      const boot = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.16, 0.25), bootMat); boot.position.set(0, -0.78, 0.055); boot.castShadow = true;
      const sole = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.045, 0.27), armor); sole.position.set(0, -0.855, 0.055);
      hip.add(thigh, knee, shin, boot, sole); return hip;
    }
    const legL = makeLeg(-0.145), legR = makeLeg(0.145);

    const pelvis = new THREE.Mesh(new THREE.BoxGeometry(0.39, 0.20, 0.24), pants); pelvis.position.set(0, 0.94, 0); pelvis.castShadow = true;
    const belt = new THREE.Mesh(new THREE.BoxGeometry(0.43, 0.08, 0.28), gear); belt.position.set(0, 1.00, 0);
    const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.075, 0.04), steel); buckle.position.set(0, 1.00, 0.145);
    const pouchL = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.13, 0.09), gear); pouchL.position.set(-0.22, 0.98, 0.04);
    const pouchR = pouchL.clone(); pouchR.position.x = 0.22;

    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.48, 0.24), jacket); torso.position.set(0, 1.24, 0); torso.castShadow = true;
    const vestF = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.36, 0.08), armor); vestF.position.set(0, 1.26, 0.135); vestF.castShadow = true;
    const vestB = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.38, 0.075), armor); vestB.position.set(0, 1.26, -0.135); vestB.castShadow = true;
    const mag1 = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.14, 0.055), gear); mag1.position.set(-0.095, 1.17, 0.18);
    const mag2 = mag1.clone(); mag2.position.x = 0.0;
    const mag3 = mag1.clone(); mag3.position.x = 0.095;
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.17, 0.09, 10), armor); collar.position.set(0, 1.50, 0);
    const padL = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.14, 0.22), armor); padL.position.set(-0.28, 1.43, 0); padL.rotation.z = 0.3; padL.castShadow = true;
    const padR = padL.clone(); padR.position.x = 0.28; padR.rotation.z = -0.3;

    const pack = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.36, 0.16), gear); pack.position.set(0, 1.26, -0.245); pack.castShadow = true;
    const packTop = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.068, 0.30, 10), armor); packTop.rotation.z = Math.PI * 0.5; packTop.position.set(0, 1.47, -0.24); packTop.castShadow = true;
    const packSub = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.14, 0.07), armor); packSub.position.set(0, 1.17, -0.335);
    const ledBar = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.025, 0.02), ledMat); ledBar.position.set(0, 1.38, -0.335);
    const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.012, 0.42, 6), steel); antenna.position.set(0.11, 1.62, -0.25);

    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.078, 0.09, 0.12, 10), skin); neck.position.set(0, 1.54, 0);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.165, 16, 12), skin); head.scale.set(0.92, 1.06, 0.98); head.position.set(0, 1.68, 0); head.castShadow = true;
    const helm = new THREE.Mesh(new THREE.SphereGeometry(0.186, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.58), armor); helm.scale.set(0.96, 1.02, 1.05); helm.position.set(0, 1.70, -0.015); helm.castShadow = true;
    const helmRim = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.035, 0.09), steel); helmRim.position.set(0, 1.71, 0.155);
    const nvgMount = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.065, 0.055), steel); nvgMount.position.set(0, 1.77, 0.19);
    const earL = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.045, 10), gear); earL.rotation.z = Math.PI * 0.5; earL.position.set(-0.175, 1.67, -0.02);
    const earR = earL.clone(); earR.position.x = 0.175;
    const shades = new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.088, 0.11), visor); shades.position.set(0, 1.69, 0.128);
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.335, 0.032, 0.28), gear); band.position.set(0, 1.69, -0.01);

    const armL = new THREE.Group(); armL.position.set(-0.27, 1.40, 0.02);
    const uL = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.064, 0.29, 8), jacket); uL.position.set(0, -0.14, 0); uL.castShadow = true;
    const elL = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.085, 0.085), armor); elL.position.set(0, -0.28, -0.02);
    const fL = new THREE.Mesh(new THREE.CylinderGeometry(0.060, 0.052, 0.26, 8), jacket); fL.position.set(0.08, -0.36, 0.12); fL.rotation.set(-1.1, 0, -0.3);
    const handL = new THREE.Mesh(new THREE.BoxGeometry(0.082, 0.08, 0.10), armor); handL.position.set(0.16, -0.40, 0.24);
    armL.add(uL, elL, fL, handL); armL.rotation.x = -0.35;

    const armR = new THREE.Group(); armR.position.set(0.27, 1.40, 0.02);
    const uR = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.064, 0.29, 8), jacket); uR.position.set(0, -0.14, 0); uR.castShadow = true;
    const elR = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.085, 0.085), armor); elR.position.set(0, -0.28, -0.02);
    const fR = new THREE.Mesh(new THREE.CylinderGeometry(0.060, 0.052, 0.26, 8), jacket); fR.position.set(-0.02, -0.34, 0.13); fR.rotation.set(-1.25, 0, 0.1);
    const handR = new THREE.Mesh(new THREE.BoxGeometry(0.082, 0.08, 0.10), armor); handR.position.set(-0.02, -0.36, 0.25);
    armR.add(uR, elR, fR, handR); armR.rotation.x = -0.35;

    const gun = new THREE.Group(); gun.position.set(0.24, 1.13, 0.34);
    const rec = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.098, 0.34), armor); rec.castShadow = true;
    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.060, 0.095, 0.20), gear); stock.position.set(0, -0.015, -0.25);
    const hGuard = new THREE.Mesh(new THREE.BoxGeometry(0.064, 0.072, 0.24), steel); hGuard.position.set(0, 0.012, 0.24);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.017, 0.28, 8), steel); barrel.rotation.x = Math.PI * 0.5; barrel.position.set(0, 0.020, 0.42);
    const mag = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.15, 0.065), armor); mag.position.set(0, -0.10, 0.06); mag.rotation.x = 0.2;
    const optic = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.048, 0.095), steel); optic.position.set(0, 0.072, -0.02);
    gun.add(rec, stock, hGuard, barrel, mag, optic);

    const hpBg = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 0.11), new THREE.MeshBasicMaterial({ color: 0x0f172a, side: THREE.DoubleSide }));
    hpBg.position.set(0, 2.28, 0);
    const hpFg = new THREE.Mesh(new THREE.PlaneGeometry(0.89, 0.07), new THREE.MeshBasicMaterial({ color: 0xef4444, side: THREE.DoubleSide }));
    hpFg.position.set(0, 2.28, 0.01);
    hpBg.visible = false; hpFg.visible = false;
    g.add(legL, legR, pelvis, belt, buckle, pouchL, pouchR, torso, vestF, vestB, mag1, mag2, mag3, collar, padL, padR, pack, packTop, packSub, ledBar, antenna, neck, head, helm, helmRim, nvgMount, earL, earR, shades, band, armL, armR, gun, hpBg, hpFg);
    return { group: g, legL, legR, armL, armR, gun, hpBg, hpFg, shirtMat: jacket };
  }

  // Global Match State
  let island = null, worldSeed = 2026, running = false, gameMode = 'single';
  let camMode = 0; // 0 = 3RD Over-Shoulder, 1 = FPV
  let rtMode = 'auto', motionBlurOn = true, lutIdx = 0;
  let buildMode = false, buildKind = 'wall', buildMat = 'wood', buildRot = 0;
  let tracers = [], lootItems = [], builds = [], bots = [], remotes = new Map();
  let storm = { x: 0, z: 0, r: 140, targetX: 0, targetZ: 0, targetR: 92, phase: 0, timer: 42 };
  let keys = {}, mouseDown = false, adsDown = false, dragLook = false, lastPX = 0, lastPY = 0;
  let hitMarkerTimer = 0, hitFlash = 0, recoil = 0, flashT = 0, netTick = 0, lootSeq = 1;
  let kills = 0, startPlayers = 16, joyX = 0, joyY = 0;
  let player = {
    x: 0, y: 12, z: 0, vy: 0, yaw: 0, pitch: 0, grounded: true, walkPhase: 0,
    hp: 100, shield: 0, alive: true, fireCd: 0,
    mats: { wood: 120, brick: 80, metal: 40 },
    slots: [
      { type: 'pickaxe', rarity: 0 },
      { type: 'ar', rarity: 0 },
      { type: 'shotgun', rarity: 0 },
      null, null,
      { type: 'shield', count: 1 },
      { type: 'medkit', count: 1 }
    ],
    curSlot: 1
  };
  let myAvatar = null;

  // GFX Buttons
  const camBtn = document.getElementById('cam-btn');
  const rtBtn = document.getElementById('rt-btn');
  const blurBtn = document.getElementById('blur-btn');
  const lutBtn = document.getElementById('lut-btn');
  const gpuPill = document.getElementById('gpu-pill');
  const isRTOn = () => rtMode === 'auto' ? Boolean(gpuInfo.rtCapable) : rtMode === 'on';

  function syncGfx() {
    const p = GFX.LUT_PRESETS[lutIdx], rtOn = isRTOn();
    post.applyPreset(p);
    post.uniforms.uRTEnabled.value = rtOn ? 1 : 0;
    post.uniforms.uMotionBlur.value = motionBlurOn ? 1 : 0;
    sky.uniforms.uZenith.value.setRGB(...p.zenith);
    sky.uniforms.uHorizon.value.setRGB(...p.horizon);
    sky.uniforms.uSunColor.value.setRGB(...p.sun);
    ocean.uniforms.uSunColor.value.setRGB(...p.sun);
    scene.fog.color.setHex(p.fog);
    scene.environment = GFX.buildSkyEnvMap(renderer, p);
    if (camBtn) { camBtn.textContent = camMode === 0 ? 'CAM: 3RD' : 'CAM: FPV'; camBtn.classList.toggle('active', true); }
    if (rtBtn) { rtBtn.textContent = rtMode === 'auto' ? `RT: ${rtOn ? 'ON' : 'AUTO'}` : `RT: ${rtMode.toUpperCase()}`; rtBtn.classList.toggle('active', rtOn); }
    if (blurBtn) { blurBtn.textContent = `BLUR: ${motionBlurOn ? 'ON' : 'OFF'}`; blurBtn.classList.toggle('active', motionBlurOn); }
    if (lutBtn) lutBtn.textContent = p.label;
    if (gpuPill) {
      gpuPill.textContent = gpuInfo.shortName + (gpuInfo.hasWebGPU ? ' · WGPU' : '');
      gpuPill.classList.toggle('hw-on', gpuInfo.rtCapable);
      gpuPill.title = `GPU: ${gpuInfo.raw}\nTier: ${gpuInfo.tier.toUpperCase()} | WebGPU: ${gpuInfo.hasWebGPU ? 'ano' : 'ne'}`;
    }
  }
  if (camBtn) camBtn.addEventListener('click', () => { camMode = (camMode + 1) % 2; syncGfx(); });
  if (rtBtn) rtBtn.addEventListener('click', () => { rtMode = rtMode === 'auto' ? 'on' : (rtMode === 'on' ? 'off' : 'auto'); syncGfx(); });
  if (blurBtn) blurBtn.addEventListener('click', () => { motionBlurOn = !motionBlurOn; syncGfx(); });
  if (lutBtn) lutBtn.addEventListener('click', () => { lutIdx = (lutIdx + 1) % GFX.LUT_PRESETS.length; syncGfx(); });
  syncGfx();

  function addKillFeed(txt) {
    const el = document.createElement('div');
    el.className = 'kf-item'; el.textContent = txt;
    killFeedEl.prepend(el);
    while (killFeedEl.children.length > 4) killFeedEl.lastChild.remove();
    setTimeout(() => el.remove(), 5200);
  }

  function renderHotbar() {
    const bar = document.getElementById('hotbar');
    bar.innerHTML = '';
    for (let i = 0; i < 7; i++) {
      const s = player.slots[i];
      const div = document.createElement('div');
      div.className = 'slot' + (!buildMode && player.curSlot === i ? ' active' : '');
      if (s && s.rarity !== undefined) div.style.borderColor = RARITIES[s.rarity].col;
      let inner = `<span class="key">${i + 1}</span>`;
      if (!s) inner += '<small style="color:#475569;">—</small>';
      else if (s.type === 'shield') inner += `🧪<small>Štít</small><span class="cnt">${s.count}</span>`;
      else if (s.type === 'medkit') inner += `🧰<small>Lék</small><span class="cnt">${s.count}</span>`;
      else { const wd = WPN_DEFS[s.type]; inner += `${wd.icon}<small>${wd.name}</small>`; }
      div.innerHTML = inner;
      div.addEventListener('click', () => { buildMode = false; player.curSlot = i; renderHotbar(); syncBuildUI(); });
      bar.appendChild(div);
    }
    document.getElementById('mat-wood').textContent = `🪵 ${player.mats.wood}`;
    document.getElementById('mat-brick').textContent = `🧱 ${player.mats.brick}`;
    document.getElementById('mat-metal').textContent = `⚙️ ${player.mats.metal}`;
    ['wood', 'brick', 'metal'].forEach(m => document.getElementById('mat-' + m).classList.toggle('active', buildMat === m));
    document.getElementById('shield-fill').style.width = `${player.shield}%`;
    document.getElementById('shield-num').textContent = Math.ceil(player.shield);
    document.getElementById('hp-fill').style.width = `${player.hp}%`;
    document.getElementById('hp-num').textContent = Math.ceil(player.hp);
  }

  function syncBuildUI() {
    document.querySelectorAll('.b-slot[data-b]').forEach(el => {
      el.classList.toggle('active', buildMode && el.dataset.b === buildKind);
    });
  }
  document.querySelectorAll('.b-slot[data-b]').forEach(el => {
    el.addEventListener('click', () => { buildKind = el.dataset.b; buildMode = true; renderHotbar(); syncBuildUI(); });
  });
  document.getElementById('b-rot').addEventListener('click', () => { buildRot = (buildRot + 1) % 4; });
  ['wood', 'brick', 'metal'].forEach(m => {
    document.getElementById('mat-' + m).addEventListener('click', () => { buildMat = m; renderHotbar(); });
  });

  // Loot spawning
  const lootGeo = new THREE.OctahedronGeometry(0.42, 0);
  function spawnLootItem(x, y, z, item) {
    const colHex = item.type === 'shield' ? 0x38bdf8 : (item.type === 'medkit' ? 0x4ade80 : RARITIES[item.rarity || 0].hex);
    const m = new THREE.Mesh(lootGeo, new THREE.MeshStandardMaterial({ color: colHex, emissive: colHex, emissiveIntensity: 0.75, roughness: 0.2, metalness: 0.5 }));
    m.position.set(x, y + 0.65, z);
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.72, 16), new THREE.MeshBasicMaterial({ color: colHex, side: THREE.DoubleSide, transparent: true, opacity: 0.6 }));
    ring.rotation.x = -Math.PI * 0.5; ring.position.y = -0.55;
    m.add(ring);
    island.worldGroup.add(m);
    const obj = { id: lootSeq++, x, y, z, item, mesh: m, taken: false };
    lootItems.push(obj);
    return obj;
  }

  function openChest(ch, fromNet = false) {
    if (ch.opened) return;
    ch.opened = true;
    ch.lid.rotation.x = -1.35;
    ch.beam.visible = false;
    SFX.play('chest');
    gpuFX.burst(ch.x, ch.y + 0.9, ch.z, 0xfde047, 26, 9, 0.65, 30);
    if (!fromNet) {
      net.send({ t: 'chest', id: ch.id });
      const rngW = ['ar', 'shotgun', 'smg', 'sniper'][Math.floor(Math.random() * 4)];
      const rar = Math.min(4, 1 + Math.floor(Math.random() * 4)); // Uncommon..Legendary!
      spawnLootItem(ch.x + 1.0, ch.y, ch.z + 0.7, { type: rngW, rarity: rar });
      spawnLootItem(ch.x - 1.0, ch.y, ch.z + 0.8, { type: Math.random() < 0.55 ? 'shield' : 'medkit', count: 1 });
      player.mats.wood += 30; player.mats.brick += 20; player.mats.metal += 10;
      renderHotbar();
    }
  }

  function pickupLoot(lo) {
    if (lo.taken) return;
    lo.taken = true;
    island.worldGroup.remove(lo.mesh);
    const it = lo.item;
    if (it.type === 'shield') {
      const s = player.slots[5]; s ? (s.count += 1) : (player.slots[5] = { type: 'shield', count: 1 });
    } else if (it.type === 'medkit') {
      const s = player.slots[6]; s ? (s.count += 1) : (player.slots[6] = { type: 'medkit', count: 1 });
    } else {
      const existing = player.slots.findIndex((sl, idx) => idx >= 1 && idx <= 4 && sl && sl.type === it.type);
      if (existing >= 0) {
        if ((it.rarity || 0) >= (player.slots[existing].rarity || 0)) player.slots[existing] = it;
      } else {
        const empty = player.slots.findIndex((sl, idx) => idx >= 1 && idx <= 4 && !sl);
        if (empty >= 0) player.slots[empty] = it;
        else if (player.curSlot >= 1 && player.curSlot <= 4) player.slots[player.curSlot] = it;
      }
      addKillFeed(`📦 Sebrán ${RARITIES[it.rarity || 0].name} ${WPN_DEFS[it.type].name}`);
    }
    SFX.play('chest');
    renderHotbar();
  }

  // Exact Ground + Roof + Built Ramp height sampler!
  function sampleGroundY(x, z, curY) {
    let best = island.getHeight(x, z);
    // Static hollow building floors/roofs
    for (const c of island.colliders) {
      if (!c.alive || c.destructible) continue;
      if (Math.abs(x - c.x) <= c.hw + 0.35 && Math.abs(z - c.z) <= c.hd + 0.35) {
        const top = c.y + c.hh;
        if (top <= curY + 1.3 && top > best) best = top;
      }
    }
    // Player-built floors, ramps & cones
    for (const b of builds) {
      if (!b.alive) continue;
      if (Math.abs(x - b.x) <= GRID * 0.52 && Math.abs(z - b.z) <= GRID * 0.52) {
        if (b.kind === 'floor') {
          const top = b.y + 0.14;
          if (top <= curY + 1.3 && top > best) best = top;
        } else if (b.kind === 'ramp') {
          const dx = x - b.x, dz = z - b.z;
          const rot = b.rot * Math.PI * 0.5;
          const fwd = dx * Math.sin(rot) + dz * Math.cos(rot);
          const side = dx * Math.cos(rot) - dz * Math.sin(rot);
          if (Math.abs(side) <= GRID * 0.52 && Math.abs(fwd) <= GRID * 0.56) {
            const rampY = b.y + ((fwd + GRID * 0.5) / GRID) * WALL_H;
            if (rampY <= curY + 1.6 && rampY > best) best = rampY;
          }
        } else if (b.kind === 'cone') {
          const top = b.y + WALL_H * 0.65 * Math.max(0, 1 - Math.hypot(x - b.x, z - b.z) / (GRID * 0.65));
          if (top <= curY + 1.5 && top > best) best = top;
        }
      }
    }
    return best;
  }

  function resolveWalls(x, y, z, radius = 0.52) {
    let rx = x, rz = z;
    const all = island.colliders.concat(builds.filter(b => b.alive && b.kind === 'wall').map(b => {
      const rot90 = b.rot % 2 === 1;
      return { x: b.x, y: b.y + WALL_H * 0.5, z: b.z, hw: rot90 ? 0.25 : GRID * 0.5, hh: WALL_H * 0.5, hd: rot90 ? GRID * 0.5 : 0.25, alive: true, destructible: true };
    }));
    for (const c of all) {
      if (!c.alive || !c.destructible) continue;
      if (y + 1.6 < c.y - c.hh || y > c.y + c.hh - 0.15) continue;
      const cx = Math.max(c.x - c.hw, Math.min(c.x + c.hw, rx));
      const cz = Math.max(c.z - c.hd, Math.min(c.z + c.hd, rz));
      const dx = rx - cx, dz = rz - cz, d2 = dx * dx + dz * dz;
      if (d2 < radius * radius) {
        if (d2 > 1e-6) { const d = Math.sqrt(d2); rx += (dx / d) * (radius - d); rz += (dz / d) * (radius - d); }
        else { rx += radius; }
      }
    }
    // Harvestable tree trunks / rocks
    for (const pr of island.props) {
      if (!pr.alive) continue;
      const dx = rx - pr.x, dz = rz - pr.z, d = Math.hypot(dx, dz), minD = pr.r + radius * 0.5;
      if (d < minD && d > 1e-4) { rx = pr.x + (dx / d) * minD; rz = pr.z + (dz / d) * minD; }
    }
    // Clamp softly to island outer ocean boundary
    const lim = 128;
    const rad = Math.hypot(rx, rz);
    if (rad > lim) { rx = (rx / rad) * lim; rz = (rz / rad) * lim; }
    return [rx, rz];
  }

  function getBuildSnap() {
    const dist = 5.4;
    const tx = player.x + Math.sin(player.yaw) * dist;
    const tz = player.z + Math.cos(player.yaw) * dist;
    const gx = Math.round(tx / GRID) * GRID;
    const gz = Math.round(tz / GRID) * GRID;
    const gy = Math.floor((player.y + 0.35) / WALL_H) * WALL_H;
    const baseTerrain = island.getHeight(gx, gz);
    const snapY = Math.max(baseTerrain - 0.1, gy);
    const snapRot = (buildRot + Math.round(player.yaw / (Math.PI * 0.5))) & 3;
    return { kind: buildKind, mat: buildMat, x: gx, y: snapY, z: gz, rot: snapRot };
  }

  function placeBuild(spec, fromNet = false) {
    if (!fromNet) {
      if (player.mats[spec.mat] < 10) return false;
      player.mats[spec.mat] -= 10;
      renderHotbar();
    }
    const maxHp = spec.mat === 'metal' ? 450 : (spec.mat === 'brick' ? 300 : 150);
    const mat = island.mats[spec.mat] || island.mats.wood;
    let mesh;
    if (spec.kind === 'wall') {
      mesh = new THREE.Mesh(new THREE.BoxGeometry(GRID, WALL_H, 0.28), mat);
      mesh.position.set(spec.x, spec.y + WALL_H * 0.5, spec.z);
      mesh.rotation.y = spec.rot * Math.PI * 0.5;
    } else if (spec.kind === 'floor') {
      mesh = new THREE.Mesh(new THREE.BoxGeometry(GRID, 0.24, GRID), mat);
      mesh.position.set(spec.x, spec.y, spec.z);
    } else if (spec.kind === 'ramp') {
      mesh = new THREE.Mesh(new THREE.BoxGeometry(GRID, 0.26, Math.hypot(GRID, WALL_H)), mat);
      mesh.position.set(spec.x, spec.y + WALL_H * 0.5, spec.z);
      mesh.rotation.set(-Math.atan2(WALL_H, GRID), spec.rot * Math.PI * 0.5, 0, 'YXZ');
    } else {
      mesh = new THREE.Mesh(new THREE.ConeGeometry(GRID * 0.72, WALL_H * 0.75, 4), mat);
      mesh.position.set(spec.x, spec.y + WALL_H * 0.37, spec.z);
      mesh.rotation.y = Math.PI * 0.25;
    }
    mesh.castShadow = true; mesh.receiveShadow = true;
    island.worldGroup.add(mesh);
    const b = Object.assign({}, spec, { mesh, hp: maxHp, maxHp, alive: true });
    builds.push(b);
    SFX.play('build');
    gpuFX.burst(spec.x, spec.y + 1.2, spec.z, 0x7dd3fc, 10, 5, 0.35, 20);
    if (!fromNet) net.send({ t: 'build', spec });
    return true;
  }

  // Tracers
  function spawnTracer(ax, ay, az, bx, by, bz, hex = 0xfef08a) {
    const geo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(ax, ay, az), new THREE.Vector3(bx, by, bz)]);
    const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: hex, transparent: true, opacity: 0.9 }));
    scene.add(line);
    tracers.push({ line, life: 0.085 });
  }

  function damageTarget(target, dmg, attackerName, isLocalAttacker = false) {
    if (!target || !target.alive) return;
    let rem = dmg;
    if (target.shield > 0) { const s = Math.min(target.shield, rem); target.shield -= s; rem -= s; }
    target.hp -= rem;
    if (isLocalAttacker) { hitMarkerTimer = 0.16; SFX.play('hit'); }
    if (target.hp <= 0) {
      target.hp = 0; target.alive = false;
      if (target.avatar) target.avatar.group.visible = false;
      gpuFX.burst(target.x, target.y + 1.2, target.z, 0x38bdf8, 28, 10, 0.65, 30);
      if (target.isBot) {
        addKillFeed(`💀 ${attackerName} eliminoval ${target.name}`);
        spawnLootItem(target.x, target.y, target.z, { type: Math.random() < 0.5 ? 'shield' : 'medkit', count: 1 });
        spawnLootItem(target.x + 0.8, target.y, target.z + 0.4, { type: target.weapon, rarity: Math.min(4, 1 + Math.floor(Math.random() * 3)) });
        if (isLocalAttacker) { kills++; player.mats.wood += 25; player.mats.brick += 15; renderHotbar(); }
      } else if (target === player) {
        hitFlash = 0.9;
        endMatch(false);
      }
      updateAliveUI();
    } else if (target.isBot && isLocalAttacker && target.mats > 0 && Math.random() < 0.45) {
      // Defensive Fortnite bot building reaction!
      target.mats -= 10;
      const yaw = Math.atan2(player.x - target.x, player.z - target.z);
      const wx = target.x + Math.sin(yaw) * 2.8, wz = target.z + Math.cos(yaw) * 2.8;
      placeBuild({ kind: 'wall', mat: 'wood', x: wx, y: island.getHeight(wx, wz) - 0.1, z: wz, rot: Math.round(yaw / (Math.PI * 0.5)) & 3 }, true);
    }
  }

  function shootWeapon() {
    if (buildMode) { placeBuild(getBuildSnap(), false); player.fireCd = 0.14; return; }
    const slot = player.slots[player.curSlot];
    if (!slot) return;
    if (slot.type === 'shield') {
      if (player.shield >= 100 || slot.count <= 0) return;
      slot.count--; player.shield = Math.min(100, player.shield + 50);
      if (slot.count <= 0) player.slots[player.curSlot] = null;
      SFX.play('chest'); gpuFX.burst(player.x, player.y + 1.2, player.z, 0x38bdf8, 22, 5, 0.55, 24);
      renderHotbar(); player.fireCd = 0.6; return;
    }
    if (slot.type === 'medkit') {
      if (player.hp >= 100 || slot.count <= 0) return;
      slot.count--; player.hp = Math.min(100, player.hp + 75);
      if (slot.count <= 0) player.slots[player.curSlot] = null;
      SFX.play('chest'); gpuFX.burst(player.x, player.y + 1.2, player.z, 0x4ade80, 22, 5, 0.55, 24);
      renderHotbar(); player.fireCd = 0.6; return;
    }

    const wd = WPN_DEFS[slot.type], rar = RARITIES[slot.rarity || 0];
    player.fireCd = wd.cd;
    recoil = Math.min(1.0, recoil + (slot.type === 'shotgun' || slot.type === 'sniper' ? 0.95 : 0.35));
    flashT = 0.05;
    SFX.play(slot.type);

    const eyeX = player.x, eyeY = player.y + 1.62, eyeZ = player.z;
    const baseDmg = Math.round(wd.dmg * rar.mul);

    for (let p = 0; p < wd.pellets; p++) {
      const yaw = player.yaw + (Math.random() - 0.5) * wd.spread;
      const pitch = player.pitch + (Math.random() - 0.5) * wd.spread * 0.7;
      const cp = Math.cos(pitch);
      const dx = Math.sin(yaw) * cp, dy = Math.sin(pitch), dz = Math.cos(yaw) * cp;
      let hitT = wd.range, hitKind = null, hitObj = null;

      // 0. Check static destructible building walls (slab ray-AABB)
      for (const c of island.colliders) {
        if (!c.alive || !c.destructible) continue;
        let tmin = 0, tmax = hitT;
        const dirs = [dx, dy, dz], orig = [eyeX, eyeY, eyeZ], ctr = [c.x, c.y, c.z], half = [c.hw, c.hh, c.hd];
        let hitBox = true;
        for (let ax = 0; ax < 3; ax++) {
          const mn = ctr[ax] - half[ax], mx = ctr[ax] + half[ax];
          if (Math.abs(dirs[ax]) < 1e-6) { if (orig[ax] < mn || orig[ax] > mx) { hitBox = false; break; } }
          else {
            let t1 = (mn - orig[ax]) / dirs[ax], t2 = (mx - orig[ax]) / dirs[ax];
            if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
            tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2);
            if (tmin > tmax) { hitBox = false; break; }
          }
        }
        if (hitBox && tmin > 0.1 && tmin < hitT) { hitT = tmin; hitKind = 'wall'; hitObj = c; }
      }
      // 1. Check bots & remote players
      const targets = bots.filter(b => b.alive).concat([...remotes.values()].filter(r => r.alive));
      for (const b of targets) {
        const vx = b.x - eyeX, vy = (b.y + 1.15) - eyeY, vz = b.z - eyeZ;
        const t = vx * dx + vy * dy + vz * dz;
        if (t > 0 && t < hitT) {
          const px = eyeX + dx * t - b.x, py = eyeY + dy * t - (b.y + 1.15), pz = eyeZ + dz * t - b.z;
          if (Math.hypot(px, pz) < 0.78 && Math.abs(py) < 1.15) { hitT = t; hitKind = 'actor'; hitObj = b; }
        }
      }
      // 2. Check harvestable props (trees/rocks/crates)
      for (const pr of island.props) {
        if (!pr.alive) continue;
        const vx = pr.x - eyeX, vy = (pr.y + 1.5) - eyeY, vz = pr.z - eyeZ;
        const t = vx * dx + vy * dy + vz * dz;
        if (t > 0 && t < hitT && Math.hypot(eyeX + dx * t - pr.x, eyeZ + dz * t - pr.z) < pr.r + 0.35 && Math.abs(eyeY + dy * t - (pr.y + 1.8)) < 3.6) {
          hitT = t; hitKind = 'prop'; hitObj = pr;
        }
      }
      // 3. Check player builds
      for (const b of builds) {
        if (!b.alive) continue;
        const vx = b.x - eyeX, vy = (b.y + 1.8) - eyeY, vz = b.z - eyeZ;
        const t = vx * dx + vy * dy + vz * dz;
        if (t > 0 && t < hitT && Math.hypot(eyeX + dx * t - b.x, eyeZ + dz * t - b.z) < 2.1 && Math.abs(eyeY + dy * t - (b.y + 1.8)) < 2.1) {
          hitT = t; hitKind = 'build'; hitObj = b;
        }
      }
      const hx = eyeX + dx * hitT, hy = eyeY + dy * hitT, hz = eyeZ + dz * hitT;
      if (slot.type !== 'pickaxe') {
        spawnTracer(eyeX + Math.sin(player.yaw) * 0.6, eyeY - 0.14, eyeZ + Math.cos(player.yaw) * 0.6, hx, hy, hz, rar.hex);
        net.send({ t: 'shot', ax: eyeX, ay: eyeY, az: eyeZ, bx: hx, by: hy, bz: hz, col: rar.hex });
      }
      if (hitKind === 'actor') {
        gpuFX.burst(hx, hy, hz, 0xfef08a, 10, 6, 0.35, 22);
        if (hitObj.isRemote) {
          net.send({ t: 'hit', to: hitObj.id, dmg: baseDmg, by: net.myName });
          hitMarkerTimer = 0.16; SFX.play('hit');
        } else {
          damageTarget(hitObj, baseDmg, net.myName || 'Hráč', true);
        }
      } else if (hitKind === 'prop') {
        const col = hitObj.matType === 'wood' ? 0xb47b44 : (hitObj.matType === 'brick' ? 0x94a3b8 : 0x38bdf8);
        gpuFX.burst(hx, hy, hz, col, 10, 6, 0.4, 24);
        hitObj.hp -= slot.type === 'pickaxe' ? 35 : baseDmg;
        if (slot.type === 'pickaxe') {
          player.mats[hitObj.matType] += 10;
          renderHotbar();
        }
        if (hitObj.hp <= 0) {
          hitObj.alive = false;
          if (hitObj.hide) hitObj.hide();
          else if (hitObj.mesh) hitObj.mesh.visible = false;
          player.mats[hitObj.matType] += hitObj.amount;
          gpuFX.burst(hitObj.x, hitObj.y + 1.5, hitObj.z, col, 28, 10, 0.65, 32);
          renderHotbar();
        }
      } else if (hitKind === 'wall') {
        const col = hitObj.matType === 'brick' ? 0x94a3b8 : (hitObj.matType === 'metal' ? 0x38bdf8 : 0xb47b44);
        gpuFX.burst(hx, hy, hz, col, 8, 5, 0.32, 18);
        hitObj.hp -= slot.type === 'pickaxe' ? 35 : baseDmg;
        if (hitObj.hp <= 0) {
          hitObj.alive = false;
          if (hitObj.mesh) hitObj.mesh.visible = false;
          player.mats[hitObj.matType] += 15;
          gpuFX.burst(hitObj.x, hitObj.y, hitObj.z, col, 20, 8, 0.55, 26);
          renderHotbar();
        }
      } else if (hitKind === 'build') {
        gpuFX.burst(hx, hy, hz, 0xfbbf24, 8, 5, 0.3, 18);
        hitObj.hp -= slot.type === 'pickaxe' ? 40 : baseDmg;
        if (hitObj.hp <= 0) { hitObj.alive = false; island.worldGroup.remove(hitObj.mesh); }
      }
    }
  }

  function spawnBots(seed, count = 15) {
    const rng = TER.mulberry32(seed + 77);
    const botColors = [0xef4444, 0xf97316, 0xeab308, 0xa855f7, 0xec4899, 0x14b8a6, 0x6366f1, 0xf43f5e];
    const names = ['Volt', 'Kairo', 'Nyx', 'Zed', 'Valkyr', 'Echo', 'Nova', 'Apex', 'Rex', 'Kira', 'Blaze', 'Juno', 'Orion', 'Sable', 'Cipher'];
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + rng() * 0.4;
      const r = 24 + rng() * 68;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      const y = Math.max(0.5, island.getHeight(x, z));
      const av = createAvatar(botColors[i % botColors.length]);
      av.group.position.set(x, y, z);
      scene.add(av.group);
      bots.push({
        isBot: true, id: 'bot-' + i, name: names[i % names.length],
        x, y, z, yaw: rng() * 6.28, hp: 100, shield: Math.random() < 0.4 ? 50 : 0, alive: true,
        mats: 40, weapon: ['ar', 'smg', 'shotgun'][i % 3], fireCd: 1.0 + rng() * 2.0,
        goalX: (rng() - 0.5) * 40, goalZ: (rng() - 0.5) * 40, walkPhase: 0, avatar: av
      });
    }
  }

  function updateAliveUI() {
    const aBots = bots.filter(b => b.alive).length;
    const aRem = [...remotes.values()].filter(r => r.alive).length;
    const total = (player.alive ? 1 : 0) + aBots + aRem;
    document.getElementById('alive-pill').textContent = `👥 ${total} NAŽIVU`;
    document.getElementById('kills-pill').textContent = `💀 ${kills}`;
    if (running && player.alive && total === 1) endMatch(true);
  }

  function endMatch(win) {
    running = false;
    mouseDown = false; adsDown = false; dragLook = false;
    for (const k in keys) keys[k] = false;
    if (document.pointerLockElement === glCanvas && document.exitPointerLock) {
      try { document.exitPointerLock(); } catch (_) {}
    }
    ovTitle.textContent = win ? '🏆 VICTORY ROYALE!' : '💀 ELIMINOVÁN';
    const score = kills * 250 + (win ? 1500 : 200);
    ovSub.innerHTML = win
      ? `Poslední přeživší na ostrově! Eliminace: <b>${kills}</b> · Skóre: <b>${score}</b>`
      : `Skvělý boj! Eliminace: <b>${kills}</b> · Skóre: <b>${score}</b>`;
    overlay.classList.remove('hidden');
    if (win) SFX.play('win');
    if (window.ArganScoreAuth && typeof window.ArganScoreAuth.submitScore === 'function') {
      window.ArganScoreAuth.submitScore('Xonolite', score).catch(() => {});
    }
  }

  function startMatch(seed, mode, botCount = 15) {
    SFX.init();
    worldSeed = parseInt(seed, 10) || 2026;
    gameMode = mode;
    if (island) { scene.remove(island.terrainMesh); scene.remove(island.worldGroup); }
    bots.forEach(b => scene.remove(b.avatar.group)); bots = [];
    builds = []; lootItems = []; tracers.forEach(t => scene.remove(t.line)); tracers = [];
    remotes.forEach(r => scene.remove(r.avatar.group)); remotes.clear();

    island = TER.buildIsland(scene, pbr, worldSeed);
    const sx = mode === 'multi' ? (Math.random() - 0.5) * 14 : -20.0;
    const sz = mode === 'multi' ? (Math.random() - 0.5) * 14 : 25.0;
    const sy = Math.max(2, island.getHeight(sx, sz)) + 0.15;
    player = {
      x: sx, y: sy, z: sz, vy: 0, yaw: Math.PI - 0.18, pitch: -0.02, grounded: true, walkPhase: 0,
      hp: 100, shield: 25, alive: true, fireCd: 0,
      mats: { wood: 120, brick: 80, metal: 40 },
      slots: [
        { type: 'pickaxe', rarity: 0 },
        { type: 'ar', rarity: 1 },
        { type: 'shotgun', rarity: 0 },
        null, null,
        { type: 'shield', count: 1 },
        { type: 'medkit', count: 1 }
      ],
      curSlot: 1
    };
    kills = 0; buildMode = false; stormDmgAcc = 0;
    ghostGroup.visible = false;
    storm = { x: 0, z: 0, r: 140, targetX: (Math.random() - 0.5) * 30, targetZ: (Math.random() - 0.5) * 30, targetR: 86, phase: 0, timer: 42 };
    if (!myAvatar) { myAvatar = createAvatar(0x0284c7); scene.add(myAvatar.group); }
    spawnBots(worldSeed, botCount);
    startPlayers = 1 + botCount;
    renderHotbar(); syncBuildUI(); updateAliveUI();
    running = true;
    overlay.classList.add('hidden');
  }

  // WebRTC P2P Multiplayer Wiring
  const net = new NET.BRNet({
    onStatus: (msg, isErr) => { netStatus.textContent = msg; netStatus.style.color = isErr ? '#f87171' : '#7dd3fc'; },
    onPeerJoin: () => {
      document.getElementById('mp-start-btn').style.display = 'block';
    },
    onPeerLeave: (pid) => {
      const r = remotes.get(pid);
      if (r) { scene.remove(r.avatar.group); remotes.delete(pid); updateAliveUI(); }
    },
    onMessage: (msg, from) => {
      if (msg.t === 'welcome' && !net.isHost) {
        startMatch(msg.seed, 'multi', 10);
      } else if (msg.t === 'start' && !net.isHost) {
        startMatch(msg.seed, 'multi', msg.bots || 10);
      } else if (msg.t === 'pos' && msg.from) {
        let r = remotes.get(msg.from);
        if (!r) {
          const av = createAvatar(0x22c55e); scene.add(av.group);
          r = { isRemote: true, id: msg.from, name: msg.name || 'Hráč', x: msg.x, y: msg.y, z: msg.z, yaw: msg.yaw, hp: 100, shield: 0, alive: true, avatar: av };
          remotes.set(msg.from, r); updateAliveUI();
        }
        r.x = msg.x; r.y = msg.y; r.z = msg.z; r.yaw = msg.yaw; r.hp = msg.hp; r.alive = msg.alive;
        r.avatar.group.visible = r.alive;
        r.avatar.group.position.set(r.x, r.y, r.z);
        r.avatar.group.rotation.y = r.yaw;
      } else if (msg.t === 'shot') {
        spawnTracer(msg.ax, msg.ay, msg.az, msg.bx, msg.by, msg.bz, msg.col || 0xfef08a);
      } else if (msg.t === 'build') {
        placeBuild(msg.spec, true);
      } else if (msg.t === 'chest') {
        const ch = island && island.chests.find(c => c.id === msg.id);
        if (ch) openChest(ch, true);
      } else if (msg.t === 'hit' && msg.to === net.myId) {
        hitFlash = 0.7;
        damageTarget(player, msg.dmg, msg.by || 'Nepřítel', false);
        renderHotbar();
      }
    }
  });

  document.getElementById('sp-start-btn').addEventListener('click', () => {
    net.myName = document.getElementById('sp-name').value || 'ArganHráč';
    startMatch(document.getElementById('sp-seed').value || '2026', 'single', 15);
  });
  document.getElementById('mp-host-btn').addEventListener('click', async () => {
    const nm = document.getElementById('sp-name').value || 'Host';
    const sd = parseInt(document.getElementById('sp-seed').value, 10) || Math.floor(Math.random() * 99999);
    const res = await net.hostRoom(nm, sd);
    if (res.ok) document.getElementById('mp-start-btn').style.display = 'block';
  });
  document.getElementById('mp-join-btn').addEventListener('click', () => {
    net.joinRoom(document.getElementById('sp-name').value || 'Host', document.getElementById('mp-code').value);
  });
  document.getElementById('mp-start-btn').addEventListener('click', () => {
    const sd = parseInt(document.getElementById('sp-seed').value, 10) || 2026;
    net.send({ t: 'start', seed: sd, bots: 10 });
    startMatch(sd, 'multi', 10);
  });

  // Keyboard & Mouse Input
  window.addEventListener('keydown', (e) => {
    keys[e.code] = true;
    if (!running) return;
    if (e.code === 'KeyC') { camMode = (camMode + 1) % 2; syncGfx(); }
    if (e.code === 'KeyQ') { buildMode = !buildMode; renderHotbar(); syncBuildUI(); }
    if (e.code === 'KeyZ') { buildKind = 'wall'; buildMode = true; renderHotbar(); syncBuildUI(); }
    if (e.code === 'KeyX') { buildKind = 'ramp'; buildMode = true; renderHotbar(); syncBuildUI(); }
    if (e.code === 'KeyV') { buildKind = 'floor'; buildMode = true; renderHotbar(); syncBuildUI(); }
    if (e.code === 'KeyG') { buildKind = 'cone'; buildMode = true; renderHotbar(); syncBuildUI(); }
    if (e.code === 'KeyR') { buildRot = (buildRot + 1) % 4; }
    if (e.code === 'F1') { e.preventDefault(); buildMat = 'wood'; renderHotbar(); }
    if (e.code === 'F2') { e.preventDefault(); buildMat = 'brick'; renderHotbar(); }
    if (e.code === 'F3') { e.preventDefault(); buildMat = 'metal'; renderHotbar(); }
    if (e.code === 'KeyE') tryInteract();
    if (e.code >= 'Digit1' && e.code <= 'Digit7') {
      buildMode = false; player.curSlot = parseInt(e.code.slice(5), 10) - 1; renderHotbar(); syncBuildUI();
    }
    if (e.code === 'Space') e.preventDefault();
  });
  window.addEventListener('keyup', (e) => { keys[e.code] = false; });
  window.addEventListener('blur', () => { for (const k in keys) keys[k] = false; mouseDown = false; adsDown = false; dragLook = false; });

  function applyLook(dx, dy) {
    const sens = adsDown ? 0.0014 : 0.0028;
    player.yaw -= dx * sens;
    player.pitch = Math.max(-0.95, Math.min(0.95, player.pitch - dy * sens));
  }
  document.addEventListener('mousemove', (e) => {
    if (running && document.pointerLockElement === glCanvas) applyLook(e.movementX || 0, e.movementY || 0);
  });
  glCanvas.addEventListener('pointerdown', (e) => {
    if (!running) return;
    SFX.init();
    if (e.button === 2) { adsDown = true; return; }
    if (e.pointerType === 'mouse' && document.pointerLockElement !== glCanvas && glCanvas.requestPointerLock) {
      try { const p = glCanvas.requestPointerLock(); if (p && p.catch) p.catch(() => {}); } catch (_) {}
    }
    dragLook = true; lastPX = e.clientX; lastPY = e.clientY;
    mouseDown = true;
    if (player.fireCd <= 0) shootWeapon();
  });
  glCanvas.addEventListener('pointermove', (e) => {
    if (!running || !dragLook || document.pointerLockElement === glCanvas) return;
    applyLook(e.clientX - lastPX, e.clientY - lastPY); lastPX = e.clientX; lastPY = e.clientY;
  });
  window.addEventListener('pointerup', (e) => { if (e.button === 2) adsDown = false; else { mouseDown = false; dragLook = false; } });
  glCanvas.addEventListener('contextmenu', e => e.preventDefault());

  // Mobile Touch Controls
  const tStick = document.getElementById('t-stick'), tKnob = document.getElementById('t-knob');
  let stickId = null;
  if (tStick) {
    tStick.addEventListener('pointerdown', e => { e.preventDefault(); stickId = e.pointerId; tStick.setPointerCapture(e.pointerId); });
    tStick.addEventListener('pointermove', e => {
      if (e.pointerId !== stickId) return;
      const r = tStick.getBoundingClientRect(), maxR = r.width * 0.36;
      let dx = e.clientX - (r.left + r.width * 0.5), dy = e.clientY - (r.top + r.height * 0.5);
      const d = Math.hypot(dx, dy); if (d > maxR) { dx = dx / d * maxR; dy = dy / d * maxR; }
      joyX = dx / maxR; joyY = -dy / maxR;
      tKnob.style.transform = `translate(${dx}px, ${dy}px)`;
    });
    const rel = e => { if (e.pointerId === stickId) { stickId = null; joyX = 0; joyY = 0; tKnob.style.transform = 'translate(0,0)'; } };
    tStick.addEventListener('pointerup', rel); tStick.addEventListener('pointercancel', rel);
  }
  document.getElementById('t-fire').addEventListener('pointerdown', e => { e.preventDefault(); mouseDown = true; if (running && player.fireCd <= 0) shootWeapon(); });
  document.getElementById('t-fire').addEventListener('pointerup', () => { mouseDown = false; });
  document.getElementById('t-jump').addEventListener('pointerdown', e => { e.preventDefault(); keys['Space'] = true; });
  document.getElementById('t-jump').addEventListener('pointerup', () => { keys['Space'] = false; });
  document.getElementById('t-build').addEventListener('pointerdown', e => { e.preventDefault(); buildMode = !buildMode; renderHotbar(); syncBuildUI(); });
  document.getElementById('t-use').addEventListener('pointerdown', e => { e.preventDefault(); tryInteract(); });

  function tryInteract() {
    if (!island) return;
    for (const ch of island.chests) {
      if (!ch.opened && Math.hypot(player.x - ch.x, player.z - ch.z) < 2.7 && Math.abs(player.y - ch.y) < 2.2) {
        openChest(ch, false); return;
      }
    }
    for (const lo of lootItems) {
      if (!lo.taken && Math.hypot(player.x - lo.x, player.z - lo.z) < 3.4) { pickupLoot(lo); return; }
    }
  }

  function drawMinimap() {
    if (!island) return;
    const S = 138;
    mctx.clearRect(0, 0, S, S);
    mctx.drawImage(island.minimapCanvas, 0, 0, S, S);
    const toM = (wx, wz) => [(wx / island.ISLAND_SIZE + 0.5) * S, (wz / island.ISLAND_SIZE + 0.5) * S];
    // Storm circle
    const [sx, sy] = toM(storm.x, storm.z);
    mctx.strokeStyle = '#c084fc'; mctx.lineWidth = 2.2;
    mctx.beginPath(); mctx.arc(sx, sy, (storm.r / island.ISLAND_SIZE) * S, 0, Math.PI * 2); mctx.stroke();
    // Safe zone white dashed
    const [tx, ty] = toM(storm.targetX, storm.targetZ);
    mctx.strokeStyle = '#ffffff'; mctx.lineWidth = 1.4; mctx.setLineDash([4, 3]);
    mctx.beginPath(); mctx.arc(tx, ty, (storm.targetR / island.ISLAND_SIZE) * S, 0, Math.PI * 2); mctx.stroke();
    mctx.setLineDash([]);
    // Unopened chests
    mctx.fillStyle = '#fde047';
    for (const ch of island.chests) { if (ch.opened) continue; const [cx, cy] = toM(ch.x, ch.z); mctx.fillRect(cx - 2, cy - 2, 4, 4); }
    // Bots / remote dots when close (radar ping)
    mctx.fillStyle = '#f87171';
    for (const b of bots) { if (!b.alive) continue; if (Math.hypot(b.x - player.x, b.z - player.z) < 42) { const [bx, by] = toM(b.x, b.z); mctx.beginPath(); mctx.arc(bx, by, 2.3, 0, 6.28); mctx.fill(); } }
    // Player directional triangle
    const [px, py] = toM(player.x, player.z);
    mctx.save(); mctx.translate(px, py); mctx.rotate(-player.yaw + Math.PI);
    mctx.fillStyle = '#38bdf8'; mctx.strokeStyle = '#0f172a'; mctx.lineWidth = 1.2;
    mctx.beginPath(); mctx.moveTo(0, -5); mctx.lineTo(4, 4); mctx.lineTo(-4, 4); mctx.closePath(); mctx.fill(); mctx.stroke();
    mctx.restore();
  }

  function drawHUD() {
    const w = window.innerWidth, h = window.innerHeight;
    hctx.clearRect(0, 0, w, h);
    if (!running) return;
    const cx = w * 0.5, cy = h * 0.5;
    const isSniperAds = adsDown && player.slots[player.curSlot] && player.slots[player.curSlot].type === 'sniper';
    hctx.save();
    if (isSniperAds) {
      hctx.strokeStyle = 'rgba(0,0,0,0.85)'; hctx.lineWidth = 3;
      hctx.beginPath(); hctx.arc(cx, cy, Math.min(w, h) * 0.36, 0, 6.28); hctx.stroke();
      hctx.strokeStyle = '#38bdf8'; hctx.lineWidth = 1.5;
      hctx.beginPath(); hctx.moveTo(cx - 180, cy); hctx.lineTo(cx + 180, cy); hctx.moveTo(cx, cy - 180); hctx.lineTo(cx, cy + 180); hctx.stroke();
    } else {
      const gap = 6 + recoil * 14, len = 7;
      hctx.shadowColor = 'rgba(0,0,0,0.85)'; hctx.shadowBlur = 3;
      hctx.strokeStyle = hitMarkerTimer > 0 ? '#ef4444' : '#ffffff';
      hctx.lineWidth = 2;
      hctx.beginPath();
      hctx.moveTo(cx - gap - len, cy); hctx.lineTo(cx - gap, cy);
      hctx.moveTo(cx + gap, cy); hctx.lineTo(cx + gap + len, cy);
      hctx.moveTo(cx, cy - gap - len); hctx.lineTo(cx, cy - gap);
      hctx.moveTo(cx, cy + gap); hctx.lineTo(cx, cy + gap + len);
      hctx.stroke();
    }
    hctx.restore();
  }

  Object.defineProperty(window, '__XONOLITE_BR_DEBUG', {
    get: () => ({
      version: 'br3-organic-hero', gpu: gpuInfo.shortName, rtEnabled: isRTOn(), running, mode: gameMode,
      seed: worldSeed, camMode, buildMode, builds: builds.length, botsAlive: bots.filter(b => b.alive).length,
      chests: island ? island.chests.length : 0, trees: island ? island.counts.trees : 0,
      pines: island ? island.counts.pines : 0, oaks: island ? island.counts.oaks : 0,
      rocks: island ? island.counts.rocks : 0, shrubs: island ? island.counts.shrubs : 0,
      crates: island ? island.counts.crates : 0, grass: island ? island.counts.grass : 0, buildings: island ? island.counts.buildings : 0,
      ambientParticles: 1200, burstPool: 1400,
      hp: Math.round(player.hp), shield: Math.round(player.shield), mats: player.mats, kills,
      stormR: Math.round(storm.r), pos: [Math.round(player.x), Math.round(player.y), Math.round(player.z)]
    })
  });

  // Boot showcase island immediately behind the lobby overlay!
  island = TER.buildIsland(scene, pbr, worldSeed);

  let lastT = performance.now(), stormDmgAcc = 0, prevCamYaw = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, Math.max(0.001, (now - lastT) / 1000));
    lastT = now;
    const tSec = now * 0.001;
    sky.uniforms.uTime.value = tSec;
    ocean.uniforms.uTime.value = tSec;
    const dprFX = Math.min(window.devicePixelRatio || 1, 1.75);
    gpuFX.uniforms.uTime.value = tSec;
    gpuFX.uniforms.uPixelRatio.value = dprFX;
    ambientFX.uniforms.uTime.value = tSec;
    ambientFX.uniforms.uPixelRatio.value = dprFX;
    ambientFX.uniforms.uCenter.value.copy(camera.position);
    stormMat.uniforms.uTime.value = tSec;
    post.uniforms.uTime.value = tSec;

    // Spin floating loot drops
    for (const lo of lootItems) { if (!lo.taken) { lo.mesh.rotation.y += dt * 2.2; lo.mesh.position.y = lo.y + 0.65 + Math.sin(tSec * 3.5 + lo.id) * 0.14; } }

    // Decay tracers
    for (let i = tracers.length - 1; i >= 0; i--) {
      tracers[i].life -= dt;
      if (tracers[i].life <= 0) { scene.remove(tracers[i].line); tracers.splice(i, 1); }
    }

    if (running && player.alive) {
      if (player.fireCd > 0) player.fireCd -= dt;
      if (hitMarkerTimer > 0) hitMarkerTimer = Math.max(0, hitMarkerTimer - dt);
      if (hitFlash > 0) hitFlash = Math.max(0, hitFlash - dt * 2.2);
      if (recoil > 0) recoil = Math.max(0, recoil - dt * 3.5);
      if (flashT > 0) flashT = Math.max(0, flashT - dt);

      // Continuous auto-fire
      const sl = player.slots[player.curSlot];
      if (mouseDown && !buildMode && sl && WPN_DEFS[sl.type] && WPN_DEFS[sl.type].auto && player.fireCd <= 0) shootWeapon();

      // Storm progression (phase increments once per completed shrink cycle!)
      if (storm.timer > 0) storm.timer = Math.max(0, storm.timer - dt);
      else if (storm.r > 0) {
        storm.r = Math.max(storm.targetR, storm.r - dt * 4.5);
        if (storm.r <= storm.targetR + 0.5) {
          storm.phase = Math.min(5, storm.phase + 1);
          storm.x += (storm.targetX - storm.x) * 0.4;
          storm.z += (storm.targetZ - storm.z) * 0.4;
          storm.targetR = storm.phase >= 5 ? 0 : Math.max(12, storm.targetR * 0.56);
          storm.timer = storm.phase >= 5 ? 18 : 28;
        }
      }
      stormMesh.position.set(storm.x, 28, storm.z);
      stormMesh.scale.set(Math.max(0.5, storm.r), 1, Math.max(0.5, storm.r));
      document.getElementById('storm-pill').textContent = storm.timer > 0 ? `🌀 0:${String(Math.max(0, Math.ceil(storm.timer))).padStart(2, '0')}` : `🌀 ZÓNA ${Math.round(storm.r)}m`;

      const inStorm = Math.hypot(player.x - storm.x, player.z - storm.z) > storm.r;
      post.uniforms.uStormTint.value = inStorm ? 0.85 : 0.0;
      if (inStorm) {
        stormDmgAcc += dt;
        if (stormDmgAcc >= 1.0) { stormDmgAcc = 0; player.hp -= 4 + storm.phase * 2; hitFlash = 0.35; renderHotbar(); if (player.hp <= 0) { player.hp = 0; player.alive = false; endMatch(false); } }
      }

      // Movement
      const f = (keys['KeyW'] || keys['ArrowUp'] ? 1 : 0) - (keys['KeyS'] || keys['ArrowDown'] ? 1 : 0) + joyY;
      const s = (keys['KeyD'] || keys['ArrowRight'] ? 1 : 0) - (keys['KeyA'] || keys['ArrowLeft'] ? 1 : 0) + joyX;
      const mag = Math.hypot(f, s);
      const sprint = keys['ShiftLeft'] || keys['ShiftRight'];
      const spd = (sprint ? 11.4 : 7.8) * (adsDown ? 0.55 : 1.0);
      if (mag > 0.06) {
        const nf = f / Math.max(1, mag), nr = s / Math.max(1, mag);
        const mx = Math.sin(player.yaw) * nf - Math.cos(player.yaw) * nr;
        const mz = Math.cos(player.yaw) * nf + Math.sin(player.yaw) * nr;
        [player.x, player.z] = resolveWalls(player.x + mx * spd * dt, player.y, player.z + mz * spd * dt, 0.52);
        player.walkPhase += dt * (sprint ? 14 : 9.5);
      }

      // Vertical physics + jumping + water buoyancy
      const groundY = sampleGroundY(player.x, player.z, player.y);
      const waterLevel = -0.35;
      const effGround = Math.max(waterLevel, groundY);
      if (keys['Space'] && player.grounded) { player.vy = 10.6; player.grounded = false; }
      player.vy -= 26 * dt;
      player.y += player.vy * dt;
      if (player.y <= effGround) { player.y = effGround; player.vy = 0; player.grounded = true; }

      // Sync player avatar
      myAvatar.group.visible = camMode === 0;
      const moveAmt = mag > 0.06 ? (sprint ? 0.72 : 0.48) : 0;
      myAvatar.group.position.set(player.x, player.y + Math.abs(Math.sin(player.walkPhase)) * moveAmt * 0.09, player.z);
      myAvatar.group.rotation.set(moveAmt * 0.08, player.yaw, 0, 'YXZ');
      myAvatar.legL.rotation.x = Math.sin(player.walkPhase) * moveAmt;
      myAvatar.legR.rotation.x = -Math.sin(player.walkPhase) * moveAmt;
      if (myAvatar.armL) myAvatar.armL.rotation.x = -0.35 + Math.sin(player.walkPhase) * moveAmt * 0.14;
      myAvatar.armR.rotation.x = -0.35 - Math.sin(player.walkPhase) * moveAmt * 0.08;
      myAvatar.gun.position.y = 1.13 + Math.sin(tSec * 2.4) * 0.012 + recoil * 0.03;

      // Build ghost hologram preview
      if (buildMode) {
        const sp = getBuildSnap();
        ghostGroup.visible = true;
        ghostMat.color.setHex(player.mats[sp.mat] >= 10 ? 0x38bdf8 : 0xef4444);
        ghostWall.visible = sp.kind === 'wall'; ghostFloor.visible = sp.kind === 'floor';
        ghostRamp.visible = sp.kind === 'ramp'; ghostCone.visible = sp.kind === 'cone';
        ghostGroup.position.set(sp.x, sp.kind === 'floor' ? sp.y : sp.y + (sp.kind === 'cone' ? WALL_H * 0.37 : WALL_H * 0.5), sp.z);
        ghostGroup.rotation.y = sp.kind === 'wall' || sp.kind === 'ramp' ? sp.rot * Math.PI * 0.5 : 0;
      } else ghostGroup.visible = false;

      // Nearby interact prompt
      let prompt = '';
      for (const ch of island.chests) { if (!ch.opened && Math.hypot(player.x - ch.x, player.z - ch.z) < 2.7 && Math.abs(player.y - ch.y) < 2.2) { prompt = 'Stiskni E — Otevřít truhlu'; break; } }
      if (!prompt) for (const lo of lootItems) { if (!lo.taken && Math.hypot(player.x - lo.x, player.z - lo.z) < 3.0) { prompt = 'Stiskni E — Sebrat loot'; break; } }
      interactEl.style.display = prompt ? 'block' : 'none';
      if (prompt) interactEl.textContent = prompt;

      // AI Bots update (roam toward safe zone, fight each other & player!)
      for (const b of bots) {
        if (!b.alive) continue;
        // Pick nearest living enemy (player or another bot)
        let tgt = null, bestD = 38;
        const dp = Math.hypot(player.x - b.x, player.z - b.z);
        if (player.alive && dp < bestD) { bestD = dp; tgt = player; }
        for (const ob of bots) {
          if (ob === b || !ob.alive) continue;
          const d = Math.hypot(ob.x - b.x, ob.z - b.z);
          if (d < bestD) { bestD = d; tgt = ob; }
        }
        // Storm push inward
        if (Math.hypot(b.x - storm.targetX, b.z - storm.targetZ) > storm.targetR * 0.85) { b.goalX = storm.targetX; b.goalZ = storm.targetZ; }
        if (Math.hypot(b.x - b.goalX, b.z - b.goalZ) < 4) { b.goalX = storm.targetX + (Math.random() - 0.5) * storm.targetR; b.goalZ = storm.targetZ + (Math.random() - 0.5) * storm.targetR; }
        if (tgt && bestD < 36) {
          b.yaw = Math.atan2(tgt.x - b.x, tgt.z - b.z);
          // Strafe gently in firefights
          const st = Math.sin(tSec * 2 + b.x) * 4.5 * dt;
          [b.x, b.z] = resolveWalls(b.x + Math.cos(b.yaw) * st, b.y, b.z - Math.sin(b.yaw) * st, 0.52);
          b.fireCd -= dt;
          if (b.fireCd <= 0) {
            b.fireCd = 0.9 + Math.random() * 0.9;
            const miss = (Math.random() - 0.5) * 2.4;
            spawnTracer(b.x, b.y + 1.35, b.z, tgt.x + miss, tgt.y + 1.15, tgt.z - miss, 0xfb923c);
            if (Math.random() < (tgt === player ? 0.24 : 0.34)) {
              if (tgt === player) { hitFlash = 0.45; damageTarget(player, 7, b.name, false); renderHotbar(); }
              else damageTarget(tgt, 16, b.name, false);
            }
          }
        } else {
          const dx = b.goalX - b.x, dz = b.goalZ - b.z, d = Math.hypot(dx, dz) || 1;
          b.yaw = Math.atan2(dx, dz);
          [b.x, b.z] = resolveWalls(b.x + (dx / d) * 5.2 * dt, b.y, b.z + (dz / d) * 5.2 * dt, 0.52);
          b.walkPhase += dt * 7.5;
        }
        b.y = Math.max(-0.2, island.getHeight(b.x, b.z));
        b.avatar.group.position.set(b.x, b.y, b.z);
        b.avatar.group.rotation.y = b.yaw;
        b.avatar.legL.rotation.x = Math.sin(b.walkPhase) * 0.42;
        b.avatar.legR.rotation.x = -Math.sin(b.walkPhase) * 0.42;
        const showHp = b.hp < 100 && dp < 45;
        b.avatar.hpBg.visible = b.avatar.hpFg.visible = showHp;
        if (showHp) { b.avatar.hpBg.lookAt(camera.position); b.avatar.hpFg.lookAt(camera.position); b.avatar.hpFg.scale.x = Math.max(0.01, b.hp / 100); }
      }

      // Network state broadcast (~15 Hz)
      netTick += dt;
      if (net.connected && netTick > 0.065) {
        netTick = 0;
        net.send({ t: 'pos', name: net.myName, x: player.x, y: player.y, z: player.z, yaw: player.yaw, hp: player.hp, alive: player.alive });
      }

      // Camera: 3RD Over-the-Shoulder or FPV
      const isSniper = adsDown && sl && sl.type === 'sniper';
      const targetFov = isSniper ? 24 : (adsDown ? 50 : (camMode === 1 ? 76 : 68));
      camera.fov += (targetFov - camera.fov) * (1 - Math.exp(-10 * dt));
      camera.updateProjectionMatrix();
      const cp = Math.cos(player.pitch);
      const lookX = Math.sin(player.yaw) * cp, lookY = Math.sin(player.pitch), lookZ = Math.cos(player.yaw) * cp;
      if (camMode === 0) {
        const rightX = -Math.cos(player.yaw), rightZ = Math.sin(player.yaw);
        const dist = adsDown ? 2.6 : 5.2;
        const eyeX = player.x - lookX * dist + rightX * 0.95;
        const eyeY = Math.max(island.getHeight(eyeX, player.z - lookZ * dist) + 0.9, player.y + 2.35 - lookY * dist * 0.55);
        const eyeZ = player.z - lookZ * dist + rightZ * 0.95;
        camera.position.set(eyeX, eyeY, eyeZ);
        camera.lookAt(player.x + lookX * 45 + rightX * 0.45, player.y + 1.6 + lookY * 45, player.z + lookZ * 45 + rightZ * 0.45);
        fpvWeapon.visible = false;
      } else {
        const ex = player.x, ey = player.y + 1.68 + Math.sin(player.walkPhase) * (mag > 0.06 ? 0.04 : 0), ez = player.z;
        camera.position.set(ex, ey, ez);
        camera.lookAt(ex + lookX * 45, ey + lookY * 45, ez + lookZ * 45);
        fpvWeapon.visible = !buildMode && !isSniper;
        fpvWeapon.position.set(0.26, -0.21 - recoil * 0.04, -0.42 + recoil * 0.14);
        fpvWeapon.rotation.set(recoil * 0.28, 0, 0);
        fpvFlash.visible = flashT > 0;
        if (sl && sl.rarity !== undefined) fpvAccentMat.color.setHex(RARITIES[sl.rarity].hex);
      }
      sun.position.set(player.x + 85, 110, player.z - 75);
      sun.target.position.set(player.x, player.y, player.z);
      post.uniforms.uSpeed.value = mag > 0.06 ? (sprint ? 0.9 : 0.45) : 0;
      post.uniforms.uTurnVel.value = Math.max(-1, Math.min(1, (player.yaw - prevCamYaw) / dt * 0.22));
      prevCamYaw = player.yaw;
      post.uniforms.uHitFlash.value = hitFlash;
      drawMinimap();
      drawHUD();
    } else {
      // Sweeping scenic showcase around Tilted Pines & procedural island in Lobby!
      const t = now * 0.00016;
      camera.position.set(Math.cos(t) * 58, 30, -4 + Math.sin(t) * 58);
      camera.lookAt(4, 12, -8);
      fpvWeapon.visible = false;
      ghostGroup.visible = false;
      post.uniforms.uSpeed.value = 0; post.uniforms.uTurnVel.value = 0; post.uniforms.uHitFlash.value = 0; post.uniforms.uStormTint.value = 0;
      hctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
    }

    sky.mesh.position.copy(camera.position);
    post.render(scene, camera);
  }

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight; camera.updateProjectionMatrix();
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    post.resize(gl.drawingBufferWidth || window.innerWidth, gl.drawingBufferHeight || window.innerHeight);
    resizeHud();
  });

  // Auto-open multiplayer hint if launched via ?mode=multi
  if (new URLSearchParams(location.search).get('mode') === 'multi') {
    netStatus.textContent = 'Zadej přezdívku a klikni "Vytvořit pokoj (Host)" nebo zadej kód kamaráda.';
  }

  requestAnimationFrame(frame);
})();
