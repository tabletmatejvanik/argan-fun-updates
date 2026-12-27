(function () {
  'use strict';

  const LANE_X = [-2.6, 0.0, 2.6];
  const CHUNK_LEN = 56;
  const VISIBLE_CHUNKS = 5;
  const TRAIN_HEIGHT = 3.1;
  const TRAIN_RAMP_LEN = 6.5;

  const CREW = [
    { id: 'jake', name: 'Jake', cost: 0, desc: 'Klasický street surfer v mikině a kšiltovce.', hoodie: 0x00a8ff, pants: 0x243b6b, cap: 0xff2e55, hair: 0x3b2616, skin: 0xffcca3, shoes: 0xff3b30 },
    { id: 'tricky', name: 'Tricky', cost: 500, desc: 'Rychlá skaterka se žlutou čepicí a neonovým stylem.', hoodie: 0xff3b8d, pants: 0x1e293b, cap: 0xffd426, hair: 0xffe066, skin: 0xffd4b2, shoes: 0x00f0ff },
    { id: 'fresh', name: 'Fresh', cost: 1200, desc: 'Funkový král metra s boombox energií.', hoodie: 0x22d65e, pants: 0x4c1d95, cap: 0x00f0ff, hair: 0x1a1412, skin: 0x8d5524, shoes: 0xffd426 },
    { id: 'cyber', name: 'Cyber Argan', cost: 2500, desc: 'Futuristický běžec v plazmové zbroji arga(n).', hoodie: 0x101c3d, pants: 0x091024, cap: 0x00f5ff, hair: 0x00f5ff, skin: 0xd8f3ff, shoes: 0xff00aa }
  ];

  const BOARDS = [
    { id: 'classic', name: 'Classic Board', cost: 0, desc: 'Spolehlivý štít proti jednomu nárazu.', color: 0xff8800, trim: 0x00f0ff, superJump: false, speedBoost: 1.0 },
    { id: 'starlight', name: 'Starlight', cost: 600, desc: 'Neonově fialová deska se zářivou stopou.', color: 0xb829ff, trim: 0xffd426, superJump: false, speedBoost: 1.04 },
    { id: 'freestyler', name: 'Freestyler', cost: 1500, desc: 'Dává efekt Super Tenisek po celou jízdu!', color: 0x00f0ff, trim: 0x22d65e, superJump: true, speedBoost: 1.04 },
    { id: 'turbo', name: 'Argan Turbo', cost: 2800, desc: '+18 % rychlost a bonusové skóre při jízdě.', color: 0xff2e63, trim: 0xffea00, superJump: false, speedBoost: 1.18 }
  ];

  const UPGRADE_META = [
    { key: 'jetpack', name: 'Jetpack', desc: 'Prodlužuje let na tryskách v oblacích mincí.', baseCost: 300 },
    { key: 'sneakers', name: 'Super Tenisky', desc: 'Prodlužuje vysoké skoky nad vlaky.', baseCost: 250 },
    { key: 'magnet', name: 'Magnet na mince', desc: 'Prodlužuje přitahování mincí ze všech pruhů.', baseCost: 350 },
    { key: 'mult2x', name: '2× Násobič', desc: 'Prodlužuje dvojnásobné body během běhu.', baseCost: 400 }
  ];

  function defaultProfile() {
    return {
      coins: 250,
      keys: 3,
      boards: 3,
      headstarts: 1,
      bestScore: 0,
      unlockedCrew: ['jake'],
      selectedCrew: 'jake',
      unlockedBoards: ['classic'],
      selectedBoard: 'classic',
      upgrades: { jetpack: 1, sneakers: 1, magnet: 1, mult2x: 1 },
      missionSet: 1,
      permMult: 1,
      missions: buildMissionSet(1)
    };
  }

  function buildMissionSet(setNum) {
    const s = Math.max(1, setNum);
    const pool = [
      { type: 'coins', label: 'Nasbírej mince', target: 40 + s * 20 },
      { type: 'dist', label: 'Uběhni metrů', target: 250 + s * 120 },
      { type: 'jump', label: 'Proveď skoků', target: 12 + s * 5 },
      { type: 'roll', label: 'Proveď kotoulů', target: 8 + s * 4 },
      { type: 'powerup', label: 'Seber vylepšení', target: 2 + Math.floor(s / 2) },
      { type: 'board', label: 'Použij Hoverboard', target: 1 + Math.floor(s / 3) },
      { type: 'dodgetrain', label: 'Předběhni vlaků', target: 6 + s * 3 }
    ];
    const a = pool[(s * 2) % pool.length];
    const b = pool[(s * 2 + 2) % pool.length];
    const c = pool[(s * 2 + 4) % pool.length];
    return [
      { type: a.type, label: a.label, target: a.target, prog: 0, done: false },
      { type: b.type, label: b.label, target: b.target, prog: 0, done: false },
      { type: c.type, label: c.label, target: c.target, prog: 0, done: false }
    ];
  }

  let profile = defaultProfile();
  let saveTimeout = null;

  function loadProfileLocal() {
    try {
      const raw = localStorage.getItem('argan_save_subway-surfers');
      if (raw) mergeProfile(JSON.parse(raw));
    } catch (_) {}
  }

  function mergeProfile(data) {
    if (!data || typeof data !== 'object') return;
    const def = defaultProfile();
    profile = {
      ...def,
      ...data,
      upgrades: { ...def.upgrades, ...(data.upgrades || {}) }
    };
    if (!Array.isArray(profile.unlockedCrew) || !profile.unlockedCrew.length) profile.unlockedCrew = ['jake'];
    if (!Array.isArray(profile.unlockedBoards) || !profile.unlockedBoards.length) profile.unlockedBoards = ['classic'];
    if (!Array.isArray(profile.missions) || profile.missions.length !== 3) {
      profile.missions = buildMissionSet(profile.missionSet || 1);
    }
    profile.permMult = Math.min(30, Math.max(1, Number(profile.permMult) || 1));
  }

  function saveProfile(immediate) {
    try { localStorage.setItem('argan_save_subway-surfers', JSON.stringify(profile)); } catch (_) {}
    if (window.ArganSDK && window.ArganSDK.cloudSave) {
      clearTimeout(saveTimeout);
      if (immediate) {
        window.ArganSDK.cloudSave.save(profile).catch(() => {});
      } else {
        saveTimeout = setTimeout(() => {
          window.ArganSDK.cloudSave.save(profile).catch(() => {});
        }, 600);
      }
    }
  }

  // ==================== AUDIO ENGINE ====================
  const SFX = (function () {
    let ctx = null;
    let muted = false;
    let musicStep = 0;
    let musicTimer = 0;
    let coinStreak = 0;
    let coinStreakReset = 0;

    function ensure() {
      if (muted) return null;
      if (!ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (AC) ctx = new AC();
      }
      if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {});
      return ctx;
    }

    function tone(freq, freqEnd, dur, type, vol) {
      const c = ensure();
      if (!c) return;
      const now = c.currentTime;
      const o = c.createOscillator();
      const g = c.createGain();
      o.type = type || 'sine';
      o.frequency.setValueAtTime(freq, now);
      if (freqEnd && freqEnd !== freq) {
        o.frequency.exponentialRampToValueAtTime(Math.max(30, freqEnd), now + dur);
      }
      g.gain.setValueAtTime(vol || 0.1, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + dur);
      o.connect(g);
      g.connect(c.destination);
      o.start(now);
      o.stop(now + dur);
    }

    function noise(dur, vol) {
      const c = ensure();
      if (!c) return;
      const len = Math.floor(c.sampleRate * dur);
      const buf = c.createBuffer(1, len, c.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
      const src = c.createBufferSource();
      src.buffer = buf;
      const g = c.createGain();
      g.gain.value = vol || 0.12;
      src.connect(g);
      g.connect(c.destination);
      src.start();
    }

    const PENTA = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5];

    return {
      unlock: ensure,
      isMuted: () => muted,
      toggleMute() {
        muted = !muted;
        return muted;
      },
      tick(dt, playing) {
        if (coinStreakReset > 0) {
          coinStreakReset -= dt;
          if (coinStreakReset <= 0) coinStreak = 0;
        }
        if (!playing || muted) return;
        musicTimer += dt;
        const beat = 0.175;
        if (musicTimer >= beat) {
          musicTimer -= beat;
          const bassNotes = [110, 110, 130.81, 146.83, 110, 110, 164.81, 146.83];
          const step = musicStep % 8;
          if (step % 2 === 0) {
            tone(bassNotes[step], bassNotes[step] * 0.85, 0.14, 'triangle', 0.06);
          }
          if (step === 0 || step === 4) {
            tone(120, 42, 0.09, 'sine', 0.08);
          } else if (step % 2 === 1) {
            noise(0.035, 0.03);
          }
          if (step === 2 || step === 6) {
            tone(bassNotes[step] * 4, bassNotes[step] * 4, 0.08, 'square', 0.025);
          }
          musicStep++;
        }
      },
      coin() {
        const f = PENTA[coinStreak % PENTA.length];
        coinStreak = Math.min(coinStreak + 1, 12);
        coinStreakReset = 0.7;
        tone(f, f * 1.25, 0.09, 'sine', 0.11);
      },
      swipe() { tone(240, 460, 0.07, 'sine', 0.06); },
      jump(superJ) { tone(superJ ? 260 : 220, superJ ? 760 : 540, 0.14, 'triangle', 0.11); },
      roll() { noise(0.09, 0.08); tone(280, 120, 0.08, 'sine', 0.05); },
      powerup() {
        tone(440, 660, 0.12, 'triangle', 0.11);
        setTimeout(() => tone(660, 1046, 0.18, 'triangle', 0.11), 80);
      },
      boardOn() { tone(320, 880, 0.16, 'sawtooth', 0.08); },
      boardCrash() { noise(0.28, 0.2); tone(260, 60, 0.25, 'sawtooth', 0.16); },
      stumble() {
        noise(0.16, 0.16);
        tone(170, 75, 0.16, 'sawtooth', 0.14);
        setTimeout(() => tone(1200, 1500, 0.12, 'sine', 0.09), 70);
      },
      crash() { noise(0.32, 0.24); tone(150, 38, 0.32, 'sawtooth', 0.2); },
      horn() { tone(210, 205, 0.26, 'sawtooth', 0.05); tone(264, 258, 0.26, 'sawtooth', 0.04); },
      mission() {
        tone(523.25, 523.25, 0.12, 'triangle', 0.12);
        setTimeout(() => tone(659.25, 659.25, 0.12, 'triangle', 0.12), 90);
        setTimeout(() => tone(783.99, 1046.5, 0.22, 'triangle', 0.14), 180);
      }
    };
  })();

  // ==================== THREE.JS SCENE SETUP ====================
  const canvas = document.getElementById('game-canvas');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  if (THREE.sRGBEncoding) renderer.outputEncoding = THREE.sRGBEncoding;
  if (THREE.ACESFilmicToneMapping) {
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
  }

  const scene = new THREE.Scene();
  const SKY_DAY = new THREE.Color(0x4cc4ff);
  const SKY_SUNSET = new THREE.Color(0xff8a5b);
  const SKY_NIGHT = new THREE.Color(0x1b2452);
  scene.background = SKY_DAY.clone();
  scene.fog = new THREE.Fog(0x6fd3ff, 58, 225);

  const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.2, 260);
  camera.position.set(0, 4.4, 7.2);

  const hemiLight = new THREE.HemisphereLight(0xdff6ff, 0x3b425c, 0.95);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(0xfff6dc, 1.25);
  sunLight.position.set(16, 28, 18);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(1024, 1024);
  sunLight.shadow.bias = -0.0005;
  sunLight.shadow.camera.near = 2;
  sunLight.shadow.camera.far = 90;
  sunLight.shadow.camera.left = -16;
  sunLight.shadow.camera.right = 16;
  sunLight.shadow.camera.top = 24;
  sunLight.shadow.camera.bottom = -24;
  scene.add(sunLight);
  scene.add(sunLight.target);

  const rimLight = new THREE.DirectionalLight(0x7dd3fc, 0.42);
  rimLight.position.set(-14, 12, -16);
  scene.add(rimLight);

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  const TEX = window.SubwayTextures.createAll(renderer);
  const MODELS = window.SubwayModels.createFactory(TEX);

  const skyProps = MODELS.buildSkyProps();
  scene.add(skyProps.grp);

  function applyCrewAndBoardVisuals(parts) {
    const crew = CREW.find((c) => c.id === profile.selectedCrew) || CREW[0];
    const brd = BOARDS.find((b) => b.id === profile.selectedBoard) || BOARDS[0];
    MODELS.applyCrewAndBoardVisuals(parts, crew, brd);
  }

  const runner = MODELS.buildRunnerModel();
  applyCrewAndBoardVisuals(runner.parts);
  scene.add(runner.root);

  const chaser = MODELS.buildInspectorAndDog();
  scene.add(chaser.grp);

  // ==================== WORLD CHUNKS & ENTITIES ====================
  const chunks = [];
  const obstacles = []; // { lane, zFront, zBack, rampFront, topY, kind, isMoving, trainSpeed, mesh, wheels, beacons }
  const coins = [];     // { lane, x, y, z, mesh, taken }
  const powerups = [];  // { lane, y, z, kind, mesh, taken }
  const particles = []; // { mesh, vx, vy, vz, life }

  const GEO_PARTICLE = new THREE.BoxGeometry(1, 1, 1);
  const PARTICLE_MATS = {};
  function spawnParticle(pos, colorHex, vel, size, life) {
    if (particles.length > 90) return;
    let mat = PARTICLE_MATS[colorHex];
    if (!mat) {
      mat = new THREE.MeshBasicMaterial({ color: colorHex });
      PARTICLE_MATS[colorHex] = mat;
    }
    const m = new THREE.Mesh(GEO_PARTICLE, mat);
    m.scale.setScalar(size || 0.2);
    m.position.copy(pos);
    scene.add(m);
    particles.push({ mesh: m, vx: vel.x, vy: vel.y, vz: vel.z, life: life || 0.45, baseSize: size || 0.2 });
  }

  function createChunkFloorAndScenery(zStart) {
    const sc = MODELS.buildChunkScenery(zStart, CHUNK_LEN, LANE_X);
    scene.add(sc.grp);
    return sc.grp;
  }

  function addTrainObstacle(lane, zFront, length, hasRamp, isMoving) {
    const x = LANE_X[lane];
    const zBack = zFront - length;
    const zMid = (zFront + zBack) * 0.5;
    const livIdx = Math.floor(Math.random() * TEX.trains.length);
    const built = MODELS.buildTrainModel(length, hasRamp, isMoving, livIdx);
    built.grp.position.set(x, 0, zMid);
    scene.add(built.grp);

    const rampFront = hasRamp ? zFront + TRAIN_RAMP_LEN : zFront;
    obstacles.push({
      lane,
      zFront,
      zBack,
      rampFront,
      topY: TRAIN_HEIGHT,
      kind: 'train',
      hasRamp,
      isMoving: !!isMoving,
      trainSpeed: isMoving ? 15.0 : 0,
      hornPlayed: false,
      mesh: built.grp,
      wheels: built.wheels,
      beacons: null,
      tripped: false
    });
  }

  function addBarrier(lane, zPos, kind) {
    const built = MODELS.buildBarrierModel(kind);
    built.grp.position.set(LANE_X[lane], 0, zPos);
    scene.add(built.grp);

    obstacles.push({
      lane,
      zFront: zPos + 0.35,
      zBack: zPos - 0.35,
      rampFront: zPos + 0.35,
      topY: built.topY,
      kind,
      hasRamp: false,
      isMoving: false,
      trainSpeed: 0,
      hornPlayed: false,
      mesh: built.grp,
      wheels: null,
      beacons: built.beacons,
      tripped: false
    });
  }

  function addCoin(lane, y, z) {
    const m = MODELS.buildCoinMesh();
    m.position.set(LANE_X[lane], y, z);
    scene.add(m);
    coins.push({ lane, x: LANE_X[lane], y, z, mesh: m, taken: false });
  }

  function addCoinLine(lane, y, zStart, count, spacing) {
    for (let i = 0; i < count; i++) {
      addCoin(lane, y, zStart - i * spacing);
    }
  }

  function addCoinArc(lane, zCenter, peakY, count) {
    for (let i = 0; i < count; i++) {
      const t = i / Math.max(1, count - 1);
      const arc = Math.sin(t * Math.PI);
      addCoin(lane, 0.8 + arc * peakY, zCenter + 4.0 - t * 8.0);
    }
  }

  function addPowerup(lane, y, z, kind) {
    const m = MODELS.buildPowerupModel(kind);
    m.position.set(LANE_X[lane], y, z);
    scene.add(m);
    powerups.push({ lane, y, z, kind, mesh: m, taken: false });
  }

  function populateChunk(zStart, chunkIdx) {
    const floorGrp = createChunkFloorAndScenery(zStart);
    chunks.push({ zStart, mesh: floorGrp });

    if (chunkIdx === 0) {
      // Starter easy runway
      addCoinLine(1, 0.8, zStart - 16, 6, 3.2);
      return;
    }

    const pattern = (chunkIdx + Math.floor(Math.random() * 3)) % 8;
    const zA = zStart - 10;
    const zB = zStart - 34;

    if (pattern === 0) {
      // Ramp train on mid lane + barriers on sides + powerup on roof
      addTrainObstacle(1, zA - 8, 22, true, false);
      addBarrier(0, zA, 'hurdle');
      addBarrier(2, zA, 'slide');
      addCoinLine(1, TRAIN_HEIGHT + 0.85, zA - 10, 6, 3.2);
      if (Math.random() < 0.55) {
        const pKinds = ['jetpack', 'sneakers', 'magnet', 'mult2x', 'mystery'];
        addPowerup(1, TRAIN_HEIGHT + 1.0, zA - 28, pKinds[Math.floor(Math.random() * pKinds.length)]);
      }
      addCoinLine(0, 0.8, zB - 6, 5, 3.0);
    } else if (pattern === 1) {
      // Two static trains, one free lane + coin arc
      const free = Math.floor(Math.random() * 3);
      for (let l = 0; l < 3; l++) {
        if (l !== free) addTrainObstacle(l, zA - 4, 24, l === (free + 1) % 3, false);
      }
      addCoinArc(free, zA - 14, 2.2, 5);
      addBarrier(free, zB, 'hurdle');
      addCoinArc(free, zB, 2.2, 5);
    } else if (pattern === 2) {
      // Oncoming moving train + side hurdles
      const mLane = Math.floor(Math.random() * 3);
      addTrainObstacle(mLane, zStart - 48, 18, false, true);
      const other = (mLane + 1) % 3;
      addBarrier(other, zA, 'slide');
      addCoinLine(other, 0.8, zA - 5, 6, 3.0);
      addCoinLine((mLane + 2) % 3, 0.8, zB, 5, 3.0);
    } else if (pattern === 3) {
      // Hurdle & Slide gauntlet across all 3 lanes (every lane solvable!)
      addBarrier(0, zA, 'hurdle');
      addBarrier(1, zA, 'slide');
      addBarrier(2, zA, 'hurdle');
      addCoinArc(0, zA, 2.1, 5);
      addCoinLine(1, 0.75, zA + 4, 4, 2.8);
      addTrainObstacle(2, zB, 18, true, false);
      addCoinLine(2, TRAIN_HEIGHT + 0.85, zB - 4, 5, 3.0);
    } else if (pattern === 4) {
      // Twin ramped trains + side full barrier
      addTrainObstacle(0, zA - 6, 22, true, false);
      addTrainObstacle(2, zA - 6, 22, true, false);
      addBarrier(1, zB + 4, 'full');
      addCoinLine(0, TRAIN_HEIGHT + 0.85, zA - 10, 5, 3.2);
      addCoinLine(2, TRAIN_HEIGHT + 0.85, zA - 10, 5, 3.2);
      if (Math.random() < 0.6) {
        addPowerup(2, TRAIN_HEIGHT + 1.0, zA - 24, 'jetpack');
      }
    } else if (pattern === 5) {
      // Quick slalom trains
      addTrainObstacle(0, zA, 16, false, false);
      addTrainObstacle(1, zB + 4, 16, false, false);
      addCoinLine(2, 0.8, zA, 5, 3.2);
      addCoinLine(0, 0.8, zB, 5, 3.2);
      if (Math.random() < 0.45) addPowerup(0, 1.0, zB - 14, 'magnet');
    } else if (pattern === 6) {
      // Triple train roof run via center ramp
      addTrainObstacle(1, zA - 4, 28, true, false);
      addTrainObstacle(0, zA - 14, 22, false, false);
      addTrainObstacle(2, zA - 14, 22, false, false);
      addCoinLine(1, TRAIN_HEIGHT + 0.85, zA - 8, 7, 3.2);
      if (Math.random() < 0.5) addPowerup(0, TRAIN_HEIGHT + 1.0, zA - 20, 'sneakers');
    } else {
      // High energy oncoming + ramp combo
      addTrainObstacle(0, zStart - 44, 16, false, true);
      addTrainObstacle(2, zA - 6, 24, true, false);
      addBarrier(1, zA, 'slide');
      addCoinLine(1, 0.8, zA + 3, 5, 2.8);
      if (Math.random() < 0.45) addPowerup(1, 1.0, zB, 'mult2x');
    }
  }

  // ==================== GAMEPLAY STATE ====================
  let gameState = 'title'; // 'title' | 'playing' | 'paused' | 'saveme' | 'gameover'
  let playerLane = 1;
  let prevLane = 1;
  let playerX = 0;
  let playerY = 0;
  let playerZ = 0;
  let velY = 0;
  let onGround = true;
  let coyoteTimer = 0;
  let rollingTimer = 0;
  let inputBuffer = null; // { act: 'left'|'right'|'jump'|'roll', timer: number }

  let runSpeed = 22;
  let runDistance = 0;
  let runScore = 0;
  let runCoins = 0;
  let runMysteryBoxes = 0;
  let nextChunkZ = 14;
  let chunkIndex = 0;

  let stumbleTimer = 0;
  let introChaserTimer = 0;
  let invulnTimer = 0;
  let shakeTimer = 0;

  let pwJetpack = 0;
  let pwSneakers = 0;
  let pwMagnet = 0;
  let pwMult2x = 0;
  let pwBoard = 0;
  let headstartWindow = 0;
  let skyCoinTimer = 0;
  let reviveCount = 0;
  let saveMeTimer = 0;

  // ==================== UI ELEMENTS ====================
  const elScore = document.getElementById('hud-score');
  const elMult = document.getElementById('hud-mult');
  const elCoins = document.getElementById('hud-coins');
  const elKeys = document.getElementById('hud-keys');
  const elBoards = document.getElementById('hud-boards');
  const elBoardBtn = document.getElementById('board-hud-btn');
  const elPwStack = document.getElementById('powerup-stack');
  const elHeadstartBtn = document.getElementById('headstart-btn');
  const elHeadstartCount = document.getElementById('headstart-count');
  const elDanger = document.getElementById('danger-vignette');
  const elToast = document.getElementById('toast-banner');

  const ovTitle = document.getElementById('title-overlay');
  const ovPause = document.getElementById('pause-overlay');
  const ovShop = document.getElementById('shop-overlay');
  const ovMissions = document.getElementById('missions-overlay');
  const ovSaveMe = document.getElementById('saveme-overlay');
  const ovGameOver = document.getElementById('gameover-overlay');

  let toastTimeout = null;
  function showToast(msg) {
    elToast.textContent = msg;
    elToast.classList.add('show');
    clearTimeout(toastTimeout);
    toastTimeout = setTimeout(() => elToast.classList.remove('show'), 2200);
  }

  function currentMultiplier() {
    let m = profile.permMult;
    if (pwMult2x > 0) m *= 2;
    return m;
  }

  function updateHud() {
    const s = Math.floor(runScore).toString().padStart(6, '0');
    elScore.textContent = s.slice(0, 3) + ' ' + s.slice(3);
    const mult = currentMultiplier();
    elMult.textContent = 'x' + mult;
    elMult.classList.toggle('boosted', pwMult2x > 0);
    elCoins.textContent = (profile.coins + (gameState === 'playing' || gameState === 'paused' || gameState === 'saveme' ? runCoins : 0)).toLocaleString('cs-CZ');
    elKeys.textContent = profile.keys;
    elBoards.textContent = profile.boards;
    elBoardBtn.classList.toggle('riding', pwBoard > 0);
    elHeadstartCount.textContent = profile.headstarts;
    elHeadstartBtn.classList.toggle('hidden', !(gameState === 'playing' && headstartWindow > 0 && profile.headstarts > 0 && pwJetpack <= 0));
    elDanger.classList.toggle('active', stumbleTimer > 0 && gameState === 'playing');

    const bars = [];
    const addBar = (icon, cur, max, col) => {
      if (cur <= 0) return;
      const pct = Math.max(0, Math.min(100, (cur / max) * 100));
      bars.push(`<div class="pw-pill"><span>${icon}</span><div class="pw-bar-bg"><div class="pw-bar-fill" style="width:${pct}%;background:${col}"></div></div><span>${cur.toFixed(0)}s</span></div>`);
    };
    addBar('🚀', pwJetpack, 7 + profile.upgrades.jetpack * 1.8, '#ff6a00');
    addBar('👟', pwSneakers, 9 + profile.upgrades.sneakers * 2, '#00ff88');
    addBar('🧲', pwMagnet, 9 + profile.upgrades.magnet * 2, '#ff2e55');
    addBar('✨', pwMult2x, 9 + profile.upgrades.mult2x * 2, '#00e5ff');
    addBar('🛹', pwBoard, 30, '#ffd426');
    elPwStack.innerHTML = bars.join('');
  }

  function addMissionProgress(type, amount, absoluteMax) {
    let anyChange = false;
    for (const m of profile.missions) {
      if (m.done || m.type !== type) continue;
      if (absoluteMax) m.prog = Math.max(m.prog, amount);
      else m.prog += amount;
      anyChange = true;
      if (m.prog >= m.target) {
        m.prog = m.target;
        m.done = true;
        SFX.mission();
        showToast('MISE SPLNĚNA: ' + m.label + '!');
      }
    }
    if (anyChange && profile.missions.every((m) => m.done)) {
      profile.missionSet += 1;
      profile.permMult = Math.min(30, profile.permMult + 1);
      profile.missions = buildMissionSet(profile.missionSet);
      showToast('SADA DOKONČENA! TRVALÝ NÁSOBIČ ×' + profile.permMult);
      saveProfile(true);
    }
  }

  // ==================== WORLD CLEANUP & RESET ====================
  function clearWorld() {
    for (const c of chunks) scene.remove(c.mesh);
    chunks.length = 0;
    for (const o of obstacles) scene.remove(o.mesh);
    obstacles.length = 0;
    for (const c of coins) scene.remove(c.mesh);
    coins.length = 0;
    for (const p of powerups) scene.remove(p.mesh);
    powerups.length = 0;
    for (const pt of particles) scene.remove(pt.mesh);
    particles.length = 0;
  }

  function clearObstaclesInFront(distAhead) {
    for (let i = obstacles.length - 1; i >= 0; i--) {
      const o = obstacles[i];
      if (o.zBack <= playerZ + 4 && o.rampFront >= playerZ - distAhead) {
        for (let k = 0; k < 6; k++) {
          spawnParticle(
            new THREE.Vector3(LANE_X[o.lane], 1.5, o.zFront - 2),
            0x00f0ff,
            { x: (Math.random() - 0.5) * 10, y: 3 + Math.random() * 6, z: (Math.random() - 0.5) * 10 },
            0.35,
            0.5
          );
        }
        scene.remove(o.mesh);
        obstacles.splice(i, 1);
      }
    }
  }

  function setupTitleWorld() {
    clearWorld();
    playerLane = 1;
    prevLane = 1;
    playerX = 0;
    playerY = 0;
    playerZ = 0;
    velY = 0;
    onGround = true;
    rollingTimer = 0;
    pwJetpack = 0;
    pwSneakers = 0;
    pwMagnet = 0;
    pwMult2x = 0;
    pwBoard = 0;
    stumbleTimer = 0;
    introChaserTimer = 0;
    nextChunkZ = 14;
    chunkIndex = 0;
    for (let i = 0; i < VISIBLE_CHUNKS; i++) {
      populateChunk(nextChunkZ, chunkIndex++);
      nextChunkZ -= CHUNK_LEN;
    }
    runner.root.position.set(0, 0, 0);
    runner.root.rotation.set(0, Math.PI, 0); // facing train in idle preview
    chaser.grp.position.set(0.6, 0, 5.5);
    applyCrewAndBoardVisuals(runner.parts);
    updateHud();
  }

  function startRun() {
    SFX.unlock();
    clearWorld();
    playerLane = 1;
    prevLane = 1;
    playerX = 0;
    playerY = 0;
    playerZ = 0;
    velY = 0;
    onGround = true;
    coyoteTimer = 0;
    rollingTimer = 0;
    inputBuffer = null;

    runSpeed = 22.5;
    runDistance = 0;
    runScore = 0;
    runCoins = 0;
    runMysteryBoxes = 0;
    stumbleTimer = 0;
    introChaserTimer = 3.5;
    invulnTimer = 0;
    shakeTimer = 0;
    reviveCount = 0;

    pwJetpack = 0;
    pwSneakers = 0;
    pwMagnet = 0;
    pwMult2x = 0;
    pwBoard = 0;
    headstartWindow = 4.2;

    nextChunkZ = 14;
    chunkIndex = 0;
    for (let i = 0; i < VISIBLE_CHUNKS; i++) {
      populateChunk(nextChunkZ, chunkIndex++);
      nextChunkZ -= CHUNK_LEN;
    }

    runner.root.position.set(0, 0, 0);
    runner.root.rotation.set(0, 0, 0);
    chaser.grp.position.set(0, 0, 3.6);
    applyCrewAndBoardVisuals(runner.parts);

    ovTitle.classList.add('hidden');
    ovPause.classList.add('hidden');
    ovShop.classList.add('hidden');
    ovMissions.classList.add('hidden');
    ovSaveMe.classList.add('hidden');
    ovGameOver.classList.add('hidden');

    gameState = 'playing';
    updateHud();
  }

  // ==================== PLAYER ACTIONS ====================
  function getSurfaceYAt(lane, z, feetY) {
    let ground = 0;
    for (const o of obstacles) {
      if (o.lane !== lane) continue;
      if (o.hasRamp && z <= o.rampFront && z >= o.zFront - 0.35) {
        const t = Math.max(0, Math.min(1, (o.rampFront - z) / TRAIN_RAMP_LEN));
        const ry = t * o.topY;
        if (feetY >= ry - 1.1) ground = Math.max(ground, ry);
      }
      if (o.kind === 'train' && z <= o.zFront && z >= o.zBack) {
        if (feetY >= o.topY - 0.55) {
          ground = Math.max(ground, o.topY);
        }
      }
    }
    return ground;
  }

  function hasSuperJump() {
    const brd = BOARDS.find((b) => b.id === profile.selectedBoard) || BOARDS[0];
    return pwSneakers > 0 || (pwBoard > 0 && brd.superJump);
  }

  function tryAction(act) {
    if (gameState !== 'playing') return;
    if (act === 'left') {
      if (playerLane > 0) {
        prevLane = playerLane;
        playerLane--;
        SFX.swipe();
        return true;
      }
      return false;
    }
    if (act === 'right') {
      if (playerLane < 2) {
        prevLane = playerLane;
        playerLane++;
        SFX.swipe();
        return true;
      }
      return false;
    }
    if (act === 'jump') {
      if (pwJetpack > 0) return false;
      if (onGround || coyoteTimer > 0) {
        const sj = hasSuperJump();
        velY = sj ? 18.8 : 14.5;
        onGround = false;
        coyoteTimer = 0;
        rollingTimer = 0;
        SFX.jump(sj);
        addMissionProgress('jump', 1, false);
        return true;
      }
      return false;
    }
    if (act === 'roll') {
      if (pwJetpack > 0) return false;
      if (onGround && rollingTimer > 0.15) return false;
      if (!onGround && velY > -19) {
        velY = -23.0; // Fast fall slam!
      }
      rollingTimer = 0.65;
      SFX.roll();
      addMissionProgress('roll', 1, false);
      return true;
    }
    return false;
  }

  function queueAction(act) {
    if (!tryAction(act)) {
      inputBuffer = { act, timer: 0.16 };
    }
  }

  function activateHoverboard() {
    if (gameState !== 'playing' || pwBoard > 0 || pwJetpack > 0) return;
    if (profile.boards <= 0) {
      showToast('Nemáš žádné Hoverboardy! Kup v obchodě.');
      return;
    }
    profile.boards -= 1;
    pwBoard = 30.0;
    SFX.boardOn();
    addMissionProgress('board', 1, false);
    showToast('HOVERBOARD AKTIVNÍ!');
    saveProfile(false);
    updateHud();
  }

  function activateHeadstart() {
    if (gameState !== 'playing' || headstartWindow <= 0 || profile.headstarts <= 0) return;
    profile.headstarts -= 1;
    headstartWindow = 0;
    pwJetpack = Math.max(pwJetpack, 6.5);
    runSpeed = Math.max(runSpeed, 34);
    SFX.powerup();
    showToast('🚀 HEADSTART BOOST!');
    saveProfile(false);
  }

  function triggerPowerup(kind) {
    SFX.powerup();
    addMissionProgress('powerup', 1, false);
    if (kind === 'jetpack') {
      pwJetpack = 7 + profile.upgrades.jetpack * 1.8;
      rollingTimer = 0;
      showToast('🚀 JETPACK!');
    } else if (kind === 'sneakers') {
      pwSneakers = 9 + profile.upgrades.sneakers * 2;
      showToast('👟 SUPER TENISKY!');
    } else if (kind === 'magnet') {
      pwMagnet = 9 + profile.upgrades.magnet * 2;
      showToast('🧲 MAGNET NA MINCE!');
    } else if (kind === 'mult2x') {
      pwMult2x = 9 + profile.upgrades.mult2x * 2;
      showToast('✨ 2× NÁSOBIČ!');
    } else if (kind === 'mystery') {
      runMysteryBoxes += 1;
      showToast('🎁 TAJEMNÁ KRABICE SEBRÁNA!');
    }
  }

  function handleCrash(isStumble) {
    if (invulnTimer > 0) return;

    if (isStumble && stumbleTimer <= 0 && pwBoard <= 0) {
      // Side swipe stumble: bounce back & bring Inspector right behind!
      playerLane = prevLane;
      stumbleTimer = 5.5;
      invulnTimer = 0.65;
      shakeTimer = 0.35;
      SFX.stumble();
      showToast('⚠️ ZAKOPNUTÍ! REVIZOR JE ZA TEBOU!');
      return;
    }

    if (pwBoard > 0) {
      // Hoverboard shockwave saves you!
      pwBoard = 0;
      invulnTimer = 1.6;
      shakeTimer = 0.4;
      stumbleTimer = 0;
      clearObstaclesInFront(46);
      SFX.boardCrash();
      showToast('🛹 HOVERBOARD TĚ ZACHRÁNIL!');
      return;
    }

    SFX.crash();
    const keyCost = Math.pow(2, reviveCount);
    if (profile.keys >= keyCost && reviveCount < 3) {
      gameState = 'saveme';
      saveMeTimer = 4.0;
      document.getElementById('saveme-cost').textContent = keyCost;
      ovSaveMe.classList.remove('hidden');
    } else {
      finishRun();
    }
  }

  function reviveWithKeys() {
    const keyCost = Math.pow(2, reviveCount);
    if (profile.keys < keyCost) return;
    profile.keys -= keyCost;
    reviveCount += 1;
    ovSaveMe.classList.add('hidden');
    clearObstaclesInFront(58);
    stumbleTimer = 0;
    invulnTimer = 2.0;
    playerY = Math.max(playerY, 0);
    velY = 0;
    gameState = 'playing';
    SFX.powerup();
    showToast('🔑 ZACHRÁNĚN! BĚŽ DÁL!');
    saveProfile(false);
  }

  function openMysteryBoxReward() {
    if (runMysteryBoxes <= 0) return null;
    const roll = Math.random();
    if (roll < 0.45) {
      const c = 150 + Math.floor(Math.random() * 450);
      profile.coins += c;
      return `🎁 Tajemná krabice (${runMysteryBoxes}×): +${c} mincí!`;
    } else if (roll < 0.72) {
      const k = 1 + Math.floor(Math.random() * 2);
      profile.keys += k;
      return `🎁 Tajemná krabice (${runMysteryBoxes}×): +${k} klíčů!`;
    } else if (roll < 0.90) {
      profile.boards += 2;
      return `🎁 Tajemná krabice (${runMysteryBoxes}×): +2 Hoverboardy!`;
    } else {
      profile.headstarts += 1;
      return `🎁 Tajemná krabice (${runMysteryBoxes}×): +1 Headstart!`;
    }
  }

  function finishRun() {
    gameState = 'gameover';
    ovSaveMe.classList.add('hidden');
    const finalScore = Math.floor(runScore);
    profile.coins += runCoins;
    const isNewBest = finalScore > profile.bestScore;
    if (isNewBest) profile.bestScore = finalScore;

    const rewardText = openMysteryBoxReward();
    const mbBanner = document.getElementById('mystery-box-banner');
    if (rewardText) {
      document.getElementById('mystery-box-text').textContent = rewardText;
      mbBanner.style.display = 'block';
    } else {
      mbBanner.style.display = 'none';
    }

    document.getElementById('go-title').textContent = isNewBest ? '🎉 NOVÝ REKORD!' : 'KONEC BĚHU';
    document.getElementById('go-score').textContent = finalScore.toLocaleString('cs-CZ');
    document.getElementById('go-best').textContent = profile.bestScore.toLocaleString('cs-CZ');
    document.getElementById('go-coins').textContent = runCoins.toLocaleString('cs-CZ');
    document.getElementById('go-dist').textContent = Math.floor(runDistance) + ' m';

    ovGameOver.classList.remove('hidden');
    saveProfile(true);
    updateHud();

    if (window.ArganSDK && window.ArganSDK.scores) {
      window.ArganSDK.scores.submit(finalScore).then(() => loadLeaderboard()).catch(() => loadLeaderboard());
    } else {
      loadLeaderboard();
    }
  }

  async function loadLeaderboard() {
    const box = document.getElementById('lb-box');
    try {
      let arr = [];
      if (window.ArganSDK && window.ArganSDK.scores) {
        const res = await window.ArganSDK.scores.getLeaderboard(8);
        arr = Array.isArray(res) ? res : (res && res.scores) ? res.scores : [];
      }
      if (!arr.length) {
        box.innerHTML = '<div style="text-align:center;color:#9db0d4;">Zatím žádné rekordy v žebříčku — buď první!</div>';
        return;
      }
      const esc = (s) => String(s || 'Anon').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
      box.innerHTML = '<div style="text-align:center;color:#ffd426;font-weight:700;margin-bottom:4px;">🏆 ŽEBŘÍČEK ARGAN METRO</div>' +
        arr.slice(0, 6).map((r, i) => `<div class="lb-row"><span>#${i + 1} ${esc(r.player || r.username || r.name || 'Anon')}</span><strong>${Number(r.score).toLocaleString('cs-CZ')}</strong></div>`).join('');
    } catch (_) {
      box.innerHTML = '<div style="text-align:center;color:#9db0d4;">Žebříček dočasně nedostupný.</div>';
    }
  }

  // ==================== SHOP & MISSIONS UI ====================
  let activeShopTab = 'crew';
  function renderShop() {
    const el = document.getElementById('shop-content');
    if (activeShopTab === 'crew') {
      el.innerHTML = CREW.map((c) => {
        const owned = profile.unlockedCrew.includes(c.id);
        const eq = profile.selectedCrew === c.id;
        return `<div class="item-card ${eq ? 'selected' : ''}">
          <div><div class="item-name">${c.name}</div><div class="item-desc">${c.desc}</div></div>
          <button class="item-btn ${eq ? 'equipped' : owned ? 'equip' : ''}" data-crew="${c.id}">
            ${eq ? '✓ VYBRÁNO' : owned ? 'VYBRAT' : '🪙 ' + c.cost}
          </button>
        </div>`;
      }).join('');
    } else if (activeShopTab === 'boards') {
      el.innerHTML = BOARDS.map((b) => {
        const owned = profile.unlockedBoards.includes(b.id);
        const eq = profile.selectedBoard === b.id;
        return `<div class="item-card ${eq ? 'selected' : ''}">
          <div><div class="item-name">${b.name}</div><div class="item-desc">${b.desc}</div></div>
          <button class="item-btn ${eq ? 'equipped' : owned ? 'equip' : ''}" data-board="${b.id}">
            ${eq ? '✓ VYBRÁNO' : owned ? 'VYBRAT' : '🪙 ' + b.cost}
          </button>
        </div>`;
      }).join('');
    } else {
      const upHtml = UPGRADE_META.map((u) => {
        const lvl = profile.upgrades[u.key] || 1;
        const cost = u.baseCost * lvl;
        const maxed = lvl >= 5;
        return `<div class="item-card">
          <div><div class="item-name">${u.name} (Lvl ${lvl}/5)</div><div class="item-desc">${u.desc}</div></div>
          <button class="item-btn" data-up="${u.key}" ${maxed ? 'disabled' : ''}>${maxed ? 'MAX' : '🪙 ' + cost}</button>
        </div>`;
      }).join('');
      const consHtml = `
        <div class="item-card">
          <div><div class="item-name">🛹 Hoverboard (+1)</div><div class="item-desc">Máš: ${profile.boards} ks · Aktivace Mezerníkem nebo 2× klikem.</div></div>
          <button class="item-btn" data-cons="board">🪙 150</button>
        </div>
        <div class="item-card">
          <div><div class="item-name">🚀 Headstart (+1)</div><div class="item-desc">Máš: ${profile.headstarts} ks · Okamžitý raketový start!</div></div>
          <button class="item-btn" data-cons="headstart">🪙 400</button>
        </div>`;
      el.innerHTML = upHtml + consHtml;
    }

    el.querySelectorAll('button').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (btn.dataset.crew) {
          const item = CREW.find((x) => x.id === btn.dataset.crew);
          if (!item) return;
          if (profile.unlockedCrew.includes(item.id)) {
            profile.selectedCrew = item.id;
          } else if (profile.coins >= item.cost) {
            profile.coins -= item.cost;
            profile.unlockedCrew.push(item.id);
            profile.selectedCrew = item.id;
            SFX.powerup();
          } else return showToast('Nedostatek mincí!');
        } else if (btn.dataset.board) {
          const item = BOARDS.find((x) => x.id === btn.dataset.board);
          if (!item) return;
          if (profile.unlockedBoards.includes(item.id)) {
            profile.selectedBoard = item.id;
          } else if (profile.coins >= item.cost) {
            profile.coins -= item.cost;
            profile.unlockedBoards.push(item.id);
            profile.selectedBoard = item.id;
            SFX.powerup();
          } else return showToast('Nedostatek mincí!');
        } else if (btn.dataset.up) {
          const meta = UPGRADE_META.find((x) => x.key === btn.dataset.up);
          const lvl = profile.upgrades[meta.key] || 1;
          const cost = meta.baseCost * lvl;
          if (lvl < 5 && profile.coins >= cost) {
            profile.coins -= cost;
            profile.upgrades[meta.key] = lvl + 1;
            SFX.powerup();
          } else return showToast('Nedostatek mincí!');
        } else if (btn.dataset.cons === 'board') {
          if (profile.coins >= 150) {
            profile.coins -= 150;
            profile.boards += 1;
            SFX.coin();
          } else return showToast('Nedostatek mincí!');
        } else if (btn.dataset.cons === 'headstart') {
          if (profile.coins >= 400) {
            profile.coins -= 400;
            profile.headstarts += 1;
            SFX.coin();
          } else return showToast('Nedostatek mincí!');
        }
        applyCrewAndBoardVisuals(runner.parts);
        saveProfile(true);
        updateHud();
        renderShop();
      });
    });
  }

  function renderMissions(targetId) {
    const el = document.getElementById(targetId || 'missions-list');
    document.getElementById('missions-title').textContent = `🎯 MISE (SADA ${profile.missionSet} · ×${profile.permMult})`;
    el.innerHTML = profile.missions.map((m) => {
      const pct = Math.min(100, (m.prog / m.target) * 100);
      return `<div class="mission-row ${m.done ? 'done' : ''}">
        <div class="m-top"><span>${m.done ? '✅ ' : ''}${m.label}</span><span>${Math.floor(m.prog)} / ${m.target}</span></div>
        <div class="m-bar-bg"><div class="m-bar-fill" style="width:${pct}%"></div></div>
      </div>`;
    }).join('');
  }

  // ==================== INPUT HANDLERS ====================
  window.addEventListener('keydown', (e) => {
    if (e.repeat) {
      if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'].includes(e.code)) e.preventDefault();
      return;
    }
    if (e.code === 'KeyM') {
      const muted = SFX.toggleMute();
      document.getElementById('sound-btn').textContent = muted ? '🔇' : '🔊';
      return;
    }
    if (e.code === 'KeyP' || e.code === 'Escape') {
      if (gameState === 'playing') {
        gameState = 'paused';
        renderMissions('pause-missions-mini');
        ovPause.classList.remove('hidden');
      } else if (gameState === 'paused') {
        gameState = 'playing';
        ovPause.classList.add('hidden');
      }
      return;
    }
    if (gameState !== 'playing') {
      if ((e.code === 'Enter' || e.code === 'Space') && !ovTitle.classList.contains('hidden')) {
        e.preventDefault();
        startRun();
      }
      return;
    }
    if (['ArrowLeft', 'KeyA'].includes(e.code)) { e.preventDefault(); queueAction('left'); }
    else if (['ArrowRight', 'KeyD'].includes(e.code)) { e.preventDefault(); queueAction('right'); }
    else if (['ArrowUp', 'KeyW'].includes(e.code)) { e.preventDefault(); queueAction('jump'); }
    else if (['ArrowDown', 'KeyS'].includes(e.code)) { e.preventDefault(); queueAction('roll'); }
    else if (e.code === 'Space') { e.preventDefault(); activateHoverboard(); }
    else if (e.code === 'KeyH') { activateHeadstart(); }
  });

  // Touch & Mouse Swipe + Double-Tap Hoverboard
  let swipeX = null, swipeY = null, swipeUsed = false, lastTapTime = 0;
  canvas.addEventListener('pointerdown', (e) => {
    if (gameState !== 'playing') return;
    SFX.unlock();
    swipeX = e.clientX;
    swipeY = e.clientY;
    swipeUsed = false;
    const now = performance.now();
    if (now - lastTapTime < 280) {
      activateHoverboard();
      lastTapTime = 0;
    } else {
      lastTapTime = now;
    }
  });
  canvas.addEventListener('pointermove', (e) => {
    if (gameState !== 'playing' || swipeX === null || swipeUsed) return;
    const dx = e.clientX - swipeX;
    const dy = e.clientY - swipeY;
    if (Math.abs(dx) > 26 || Math.abs(dy) > 26) {
      swipeUsed = true;
      if (Math.abs(dx) > Math.abs(dy)) queueAction(dx < 0 ? 'left' : 'right');
      else queueAction(dy < 0 ? 'jump' : 'roll');
    }
  });
  const clearSwipe = () => { swipeX = null; swipeY = null; swipeUsed = false; };
  window.addEventListener('pointerup', clearSwipe);
  window.addEventListener('pointercancel', clearSwipe);

  // Button wiring
  document.getElementById('play-btn').addEventListener('click', startRun);
  document.getElementById('pause-btn').addEventListener('click', () => {
    if (gameState === 'playing') {
      gameState = 'paused';
      renderMissions('pause-missions-mini');
      ovPause.classList.remove('hidden');
    } else if (gameState === 'paused') {
      gameState = 'playing';
      ovPause.classList.add('hidden');
    }
  });
  document.getElementById('resume-btn').addEventListener('click', () => { gameState = 'playing'; ovPause.classList.add('hidden'); });
  document.getElementById('resume-x').addEventListener('click', () => { gameState = 'playing'; ovPause.classList.add('hidden'); });
  document.getElementById('restart-btn').addEventListener('click', startRun);
  document.getElementById('quit-title-btn').addEventListener('click', () => {
    gameState = 'title';
    ovPause.classList.add('hidden');
    ovTitle.classList.remove('hidden');
    setupTitleWorld();
  });
  document.getElementById('sound-btn').addEventListener('click', () => {
    const muted = SFX.toggleMute();
    document.getElementById('sound-btn').textContent = muted ? '🔇' : '🔊';
  });
  document.getElementById('board-hud-btn').addEventListener('click', activateHoverboard);
  document.getElementById('headstart-btn').addEventListener('click', activateHeadstart);

  document.getElementById('open-shop-btn').addEventListener('click', () => {
    renderShop();
    ovShop.classList.remove('hidden');
  });
  document.getElementById('close-shop-btn').addEventListener('click', () => ovShop.classList.add('hidden'));
  document.querySelectorAll('.tab-btn').forEach((tb) => {
    tb.addEventListener('click', () => {
      document.querySelectorAll('.tab-btn').forEach((x) => x.classList.remove('active'));
      tb.classList.add('active');
      activeShopTab = tb.dataset.tab;
      renderShop();
    });
  });

  document.getElementById('open-missions-btn').addEventListener('click', () => {
    renderMissions('missions-list');
    ovMissions.classList.remove('hidden');
  });
  document.getElementById('close-missions-btn').addEventListener('click', () => ovMissions.classList.add('hidden'));

  document.getElementById('open-lb-btn').addEventListener('click', () => {
    document.getElementById('go-title').textContent = '🏆 ŽEBŘÍČEK';
    document.getElementById('mystery-box-banner').style.display = 'none';
    document.getElementById('go-score').textContent = profile.bestScore.toLocaleString('cs-CZ');
    document.getElementById('go-best').textContent = profile.bestScore.toLocaleString('cs-CZ');
    document.getElementById('go-coins').textContent = profile.coins.toLocaleString('cs-CZ');
    document.getElementById('go-dist').textContent = '×' + profile.permMult;
    ovGameOver.classList.remove('hidden');
    loadLeaderboard();
  });

  document.getElementById('saveme-btn').addEventListener('click', reviveWithKeys);
  document.getElementById('saveme-skip-btn').addEventListener('click', finishRun);
  document.getElementById('go-retry-btn').addEventListener('click', startRun);
  document.getElementById('go-home-btn').addEventListener('click', () => {
    gameState = 'title';
    ovGameOver.classList.add('hidden');
    ovTitle.classList.remove('hidden');
    setupTitleWorld();
  });
  document.getElementById('go-shop-btn').addEventListener('click', () => {
    ovGameOver.classList.add('hidden');
    ovTitle.classList.remove('hidden');
    gameState = 'title';
    setupTitleWorld();
    renderShop();
    ovShop.classList.remove('hidden');
  });

  // ==================== MAIN UPDATE & RENDER LOOP ====================
  let lastTs = performance.now();
  let animTime = 0;

  function stepPlaying(dt) {
    animTime += dt;
    if (headstartWindow > 0) headstartWindow -= dt;
    if (stumbleTimer > 0) stumbleTimer = Math.max(0, stumbleTimer - dt);
    if (introChaserTimer > 0) introChaserTimer = Math.max(0, introChaserTimer - dt);
    if (invulnTimer > 0) invulnTimer = Math.max(0, invulnTimer - dt);
    if (shakeTimer > 0) shakeTimer = Math.max(0, shakeTimer - dt);

    const prevJet = pwJetpack;
    if (pwJetpack > 0) pwJetpack = Math.max(0, pwJetpack - dt);
    if (pwSneakers > 0) pwSneakers = Math.max(0, pwSneakers - dt);
    if (pwMagnet > 0) pwMagnet = Math.max(0, pwMagnet - dt);
    if (pwMult2x > 0) pwMult2x = Math.max(0, pwMult2x - dt);
    if (pwBoard > 0) pwBoard = Math.max(0, pwBoard - dt);

    // Clear landing zone right as Jetpack finishes
    if (prevJet > 0 && pwJetpack <= 0) {
      clearObstaclesInFront(58);
    }

    // Input buffer flush
    if (inputBuffer) {
      inputBuffer.timer -= dt;
      if (tryAction(inputBuffer.act) || inputBuffer.timer <= 0) {
        inputBuffer = null;
      }
    }

    // Speed progression
    const brd = BOARDS.find((b) => b.id === profile.selectedBoard) || BOARDS[0];
    const boardSpd = pwBoard > 0 ? brd.speedBoost : 1.0;
    const jetSpd = pwJetpack > 0 ? 1.48 : 1.0;
    const baseSpeed = Math.min(44, 22.5 + runDistance * 0.009);
    runSpeed = baseSpeed * boardSpd * jetSpd;

    const dz = runSpeed * dt;
    playerZ -= dz;
    runDistance += dz;
    runScore += dz * 1.15 * currentMultiplier();
    addMissionProgress('dist', dz, false);

    // Smooth lane transition
    const targetX = LANE_X[playerLane];
    const dx = targetX - playerX;
    const laneChanging = Math.abs(dx) > 0.35;
    playerX += dx * Math.min(1, dt * 16.5);

    // Vertical physics (Jetpack vs Gravity)
    if (pwJetpack > 0) {
      playerY += (8.2 - playerY) * Math.min(1, dt * 5.0);
      velY = 0;
      onGround = false;
      skyCoinTimer += dt;
      if (skyCoinTimer >= 0.09) {
        skyCoinTimer = 0;
        const skyLane = Math.floor((animTime * 1.3) % 3);
        addCoin(skyLane, 8.4, playerZ - 32);
        if (Math.random() < 0.35) addCoin((skyLane + 1) % 3, 8.4, playerZ - 32);
      }
      if (Math.random() < 0.7) {
        const colors = [0xff5500, 0xffd426, 0x00f0ff, 0xff2e82];
        spawnParticle(
          new THREE.Vector3(playerX + (Math.random() - 0.5) * 0.4, playerY + 0.6, playerZ + 0.5),
          colors[Math.floor(Math.random() * colors.length)],
          { x: (Math.random() - 0.5) * 1.8, y: -3.0 - Math.random() * 2, z: 4.0 },
          0.22,
          0.35
        );
      }
    } else {
      const surfaceY = getSurfaceYAt(playerLane, playerZ, playerY);
      if (onGround) {
        if (playerY > surfaceY + 0.25) {
          onGround = false;
          coyoteTimer = 0.11;
        } else {
          playerY = surfaceY;
          velY = 0;
        }
      }
      if (!onGround) {
        if (coyoteTimer > 0) coyoteTimer -= dt;
        const grav = hasSuperJump() ? 39.0 : 42.0;
        velY -= grav * dt;
        playerY += velY * dt;
        if (playerY <= surfaceY && velY <= 0) {
          playerY = surfaceY;
          velY = 0;
          onGround = true;
        }
      }
    }

    if (rollingTimer > 0) rollingTimer = Math.max(0, rollingTimer - dt);

    // Recycle & spawn chunks ahead
    while (nextChunkZ > playerZ - VISIBLE_CHUNKS * CHUNK_LEN) {
      populateChunk(nextChunkZ, chunkIndex++);
      nextChunkZ -= CHUNK_LEN;
    }
    for (let i = chunks.length - 1; i >= 0; i--) {
      if (chunks[i].zStart - CHUNK_LEN > playerZ + 22) {
        scene.remove(chunks[i].mesh);
        chunks.splice(i, 1);
      }
    }

    // Update obstacles & check collisions
    const playerHeadY = playerY + (rollingTimer > 0 ? 0.75 : 1.78);
    const beaconPulse = 0.75 + 0.65 * Math.sin(animTime * 9.0);
    for (let i = obstacles.length - 1; i >= 0; i--) {
      const o = obstacles[i];
      if (o.isMoving) {
        const moveDz = o.trainSpeed * dt;
        o.zFront += moveDz;
        o.zBack += moveDz;
        o.rampFront += moveDz;
        o.mesh.position.z += moveDz;
        if (o.wheels) {
          const rotDelta = (moveDz) / 0.28;
          for (let w = 0; w < o.wheels.length; w++) o.wheels[w].rotation.x += rotDelta;
        }
        if (!o.hornPlayed && o.zFront > playerZ - 36 && o.zFront < playerZ) {
          o.hornPlayed = true;
          SFX.horn();
        }
      }
      if (o.beacons) {
        for (let b = 0; b < o.beacons.length; b++) {
          o.beacons[b].scale.setScalar(0.85 + 0.25 * beaconPulse);
        }
      }
      if (o.zBack > playerZ + 18) {
        if (o.kind === 'train') addMissionProgress('dodgetrain', 1, false);
        scene.remove(o.mesh);
        obstacles.splice(i, 1);
        continue;
      }

      if (pwJetpack > 0 || invulnTimer > 0) continue;

      const laneOverlap = Math.abs(playerX - LANE_X[o.lane]) < 1.02;
      const zOverlap = playerZ - 0.38 < o.zFront && playerZ + 0.38 > o.zBack;
      if (!laneOverlap || !zOverlap) continue;

      if (o.kind === 'train') {
        if (playerY < o.topY - 0.52) {
          // Side stumble if already past the train's nose while switching lanes
          const isSideHit = laneChanging && playerZ < o.zFront - 1.4;
          handleCrash(isSideHit);
          if (gameState !== 'playing') return;
        }
      } else if (o.kind === 'hurdle') {
        if (playerY < o.topY - 0.18) {
          handleCrash(false);
          if (gameState !== 'playing') return;
        }
      } else if (o.kind === 'slide') {
        if (rollingTimer <= 0 && playerY < o.topY - 0.25 && playerHeadY > 1.25) {
          handleCrash(false);
          if (gameState !== 'playing') return;
        }
      } else if (o.kind === 'full') {
        if (playerY < o.topY - 0.2) {
          const isSideHit = laneChanging;
          handleCrash(isSideHit);
          if (gameState !== 'playing') return;
        }
      }
    }

    // Update Coins (+ Magnet attraction)
    for (let i = coins.length - 1; i >= 0; i--) {
      const c = coins[i];
      if (c.taken || c.z > playerZ + 12) {
        scene.remove(c.mesh);
        coins.splice(i, 1);
        continue;
      }
      c.mesh.rotation.y = animTime * 4.5 + c.z * 0.2;
      if (pwMagnet > 0) {
        const dxC = playerX - c.x;
        const dyC = (playerY + 1.0) - c.y;
        const dzC = playerZ - c.z;
        const d2 = dxC * dxC + dyC * dyC + dzC * dzC;
        if (d2 < 324) {
          const pull = Math.min(1, dt * 13);
          c.x += dxC * pull;
          c.y += dyC * pull;
          c.z += dzC * pull;
          c.mesh.position.set(c.x, c.y, c.z);
        }
      }
      if (Math.abs(c.x - playerX) < 1.15 && Math.abs(c.y - (playerY + 0.9)) < 1.25 && Math.abs(c.z - playerZ) < 1.25) {
        c.taken = true;
        runCoins += 1;
        runScore += 10 * currentMultiplier();
        SFX.coin();
        addMissionProgress('coins', 1, false);
        spawnParticle(c.mesh.position, 0xffd426, { x: (Math.random() - 0.5) * 3, y: 2.5, z: -2 }, 0.16, 0.25);
        scene.remove(c.mesh);
        coins.splice(i, 1);
      }
    }

    // Update Powerups
    for (let i = powerups.length - 1; i >= 0; i--) {
      const p = powerups[i];
      if (p.taken || p.z > playerZ + 12) {
        scene.remove(p.mesh);
        powerups.splice(i, 1);
        continue;
      }
      p.mesh.rotation.y = animTime * 3.0;
      p.mesh.position.y = p.y + Math.sin(animTime * 4 + p.z) * 0.22;
      if (Math.abs(LANE_X[p.lane] - playerX) < 1.25 && Math.abs(p.y - (playerY + 1.0)) < 1.4 && Math.abs(p.z - playerZ) < 1.35) {
        p.taken = true;
        triggerPowerup(p.kind);
        scene.remove(p.mesh);
        powerups.splice(i, 1);
      }
    }

    // Sky Color Day/Sunset/Night Cycle + Glowing City Windows
    const cycle = (runDistance * 0.00055) % 3;
    let skyCol;
    let winGlow = 0.12;
    if (cycle < 1) {
      skyCol = SKY_DAY.clone().lerp(SKY_SUNSET, cycle);
      winGlow = 0.08 + cycle * 0.47;
    } else if (cycle < 2) {
      skyCol = SKY_SUNSET.clone().lerp(SKY_NIGHT, cycle - 1);
      winGlow = 0.55 + (cycle - 1) * 0.60;
    } else {
      skyCol = SKY_NIGHT.clone().lerp(SKY_DAY, cycle - 2);
      winGlow = 1.15 - (cycle - 2) * 1.07;
    }
    scene.background.copy(skyCol);
    scene.fog.color.copy(skyCol);
    for (let i = 0; i < TEX.matBuildings.length; i++) {
      TEX.matBuildings[i].emissiveIntensity = winGlow;
    }

    // Move distant sun & drift clouds smoothly along Z
    skyProps.grp.position.z = playerZ;
    for (let i = 0; i < skyProps.clouds.length; i++) {
      const cl = skyProps.clouds[i];
      cl.position.z += dt * (2.5 + (i % 3));
      if (cl.position.z > -15) cl.position.z = -205;
    }
  }

  function updateRunnerAndCamera(dt) {
    const p = runner.parts;
    runner.root.position.set(playerX, playerY, playerZ);

    // Invulnerability blink
    runner.root.visible = invulnTimer <= 0 || Math.floor(animTime * 16) % 2 === 0;

    p.boardGrp.visible = pwBoard > 0 && pwJetpack <= 0;
    p.jetPackGroup.visible = pwJetpack > 0;
    if (p.jetFlames && pwJetpack > 0) {
      const flick = 0.85 + Math.sin(animTime * 42) * 0.25;
      for (let f = 0; f < p.jetFlames.length; f++) {
        p.jetFlames[f].scale.set(1, flick, 1);
      }
    }
    if (p.sprayCan) p.sprayCan.visible = gameState === 'title';
    p.magnetHalo.visible = pwMagnet > 0;
    if (pwMagnet > 0) {
      p.magnetHalo.rotation.y = animTime * 4.5;
    }
    const sj = hasSuperJump();
    p.superL.visible = sj;
    p.superR.visible = sj;

    if (gameState === 'title') {
      skyProps.grp.position.z = 0;
      runner.root.rotation.set(0, Math.PI, 0);
      p.bodyGrp.position.set(0, 0, 0);
      p.bodyGrp.rotation.set(0, 0, 0);
      p.bodyGrp.scale.set(1, 1, 1);
      p.armR.rotation.x = -1.2 + Math.sin(animTime * 8) * 0.25;
      p.armL.rotation.x = 0.1;
      p.legL.rotation.x = 0;
      p.legR.rotation.x = 0;
      camera.position.set(1.8, 2.8, 5.8);
      camera.lookAt(0, 1.4, -1.5);
    } else {
      runner.root.rotation.set(0, 0, 0);
      const laneLean = (playerX - LANE_X[playerLane]) * 0.12;
      if (pwJetpack > 0) {
        p.bodyGrp.position.set(0, 0, 0);
        p.bodyGrp.rotation.set(-1.1, 0, laneLean);
        p.bodyGrp.scale.set(1, 1, 1);
        p.armL.rotation.x = -2.4;
        p.armR.rotation.x = -2.4;
        p.legL.rotation.x = 0.2;
        p.legR.rotation.x = 0.2;
      } else if (rollingTimer > 0) {
        const ROLL_DUR = 0.65;
        const t = Math.max(0, Math.min(1, 1 - rollingTimer / ROLL_DUR));
        const ease = Math.sin(t * Math.PI);
        if (pwBoard > 0) {
          p.bodyGrp.position.set(0, -0.10 * ease, 0);
          p.bodyGrp.scale.set(1, 1 - 0.36 * ease, 1);
          p.bodyGrp.rotation.set(-0.55 * ease, 0.75, laneLean);
          p.armL.rotation.x = 0.55 * ease - 0.35;
          p.armR.rotation.x = 0.55 * ease + 0.35;
          p.legL.rotation.x = 0.35 * ease;
          p.legR.rotation.x = -0.35 * ease;
        } else {
          const rollAngle = -t * Math.PI * 2; // 0 -> -2pi forward roll along -Z
          const cy = 0.90;
          const s = 1 - 0.24 * ease; // uniform tuck scale 1.0 -> 0.76 -> 1.0
          const targetCenterY = cy * (1 - 0.18 * ease); // 0.90 -> 0.74 -> 0.90
          p.bodyGrp.scale.set(s, s, s);
          p.bodyGrp.rotation.set(rollAngle, 0, laneLean);
          p.bodyGrp.position.set(
            0,
            targetCenterY - (s * cy) * Math.cos(rollAngle),
            -(s * cy) * Math.sin(rollAngle)
          );
          p.armL.rotation.x = 1.35 * ease;
          p.armR.rotation.x = 1.35 * ease;
          p.legL.rotation.x = 1.25 * ease;
          p.legR.rotation.x = 1.25 * ease;
        }
      } else if (pwBoard > 0) {
        p.bodyGrp.position.set(0, 0, 0);
        p.bodyGrp.scale.set(1, 1, 1);
        p.bodyGrp.rotation.set(0.08, 0.75, laneLean);
        p.armL.rotation.x = -0.35;
        p.armR.rotation.x = 0.35;
        p.legL.rotation.x = 0.15;
        p.legR.rotation.x = -0.15;
      } else if (!onGround) {
        p.bodyGrp.position.set(0, 0, 0);
        p.bodyGrp.scale.set(1, 1, 1);
        p.bodyGrp.rotation.set(0.12, 0, laneLean);
        p.armL.rotation.x = -1.2;
        p.armR.rotation.x = 0.8;
        p.legL.rotation.x = 0.55;
        p.legR.rotation.x = -0.35;
      } else {
        p.bodyGrp.position.set(0, 0, 0);
        p.bodyGrp.scale.set(1, 1, 1);
        p.bodyGrp.rotation.set(0.14, 0, laneLean);
        const swing = Math.sin(animTime * runSpeed * 0.65) * 0.85;
        p.armL.rotation.x = swing;
        p.armR.rotation.x = -swing;
        p.legL.rotation.x = -swing;
        p.legR.rotation.x = swing;
      }

      // Chaser Inspector & Guard Dog animation
      const showChaser = introChaserTimer > 0 || stumbleTimer > 0;
      chaser.grp.visible = showChaser;
      if (showChaser) {
        const distBehind = stumbleTimer > 0 ? 2.4 : (3.4 + (3.5 - introChaserTimer) * 2.5);
        chaser.grp.position.set(playerX * 0.85, 0, playerZ + distBehind);
        const cs = Math.sin(animTime * 16) * 0.75;
        chaser.legL.rotation.x = cs;
        chaser.legR.rotation.x = -cs;
        if (chaser.inspArmL) chaser.inspArmL.rotation.x = -cs * 0.85;
        if (chaser.inspArmR) chaser.inspArmR.rotation.x = cs * 0.55 - 0.5;
        chaser.dog.position.y = Math.abs(Math.sin(animTime * 18)) * 0.16;
        if (chaser.dogLegs) {
          const ds = Math.sin(animTime * 20) * 0.85;
          chaser.dogLegs[0].rotation.x = ds;
          chaser.dogLegs[1].rotation.x = -ds;
          chaser.dogLegs[2].rotation.x = -ds;
          chaser.dogLegs[3].rotation.x = ds;
        }
        if (chaser.dogTail) chaser.dogTail.rotation.z = Math.sin(animTime * 22) * 0.45;
      }

      const shakeX = shakeTimer > 0 ? (Math.random() - 0.5) * 0.45 : 0;
      const shakeY = shakeTimer > 0 ? (Math.random() - 0.5) * 0.45 : 0;
      const camTargetX = playerX * 0.52 + shakeX;
      const camTargetY = playerY + (pwJetpack > 0 ? 3.2 : 4.2) + shakeY;
      const camTargetZ = playerZ + (pwJetpack > 0 ? 8.2 : 6.9);
      camera.position.x += (camTargetX - camera.position.x) * Math.min(1, dt * 10);
      camera.position.y += (camTargetY - camera.position.y) * Math.min(1, dt * 9);
      camera.position.z = camTargetZ;
      camera.lookAt(playerX * 0.42, playerY + 1.4, playerZ - 12);
    }

    sunLight.position.set(playerX + 16, playerY + 28, playerZ + 18);
    sunLight.target.position.set(playerX, playerY, playerZ - 14);
    sunLight.target.updateMatrixWorld();

    // Update burst particles
    for (let i = particles.length - 1; i >= 0; i--) {
      const pt = particles[i];
      pt.life -= dt;
      if (pt.life <= 0) {
        scene.remove(pt.mesh);
        particles.splice(i, 1);
      } else {
        pt.mesh.position.x += pt.vx * dt;
        pt.mesh.position.y += pt.vy * dt;
        pt.mesh.position.z += pt.vz * dt;
        pt.mesh.scale.setScalar(Math.max(0.02, (pt.baseSize || 0.2) * (pt.life / 0.45)));
      }
    }
  }

  function animate(ts) {
    requestAnimationFrame(animate);
    const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
    lastTs = ts;

    if (gameState === 'title') {
      animTime += dt;
    } else if (gameState === 'playing') {
      stepPlaying(dt);
      updateHud();
    } else if (gameState === 'saveme') {
      saveMeTimer -= dt;
      document.getElementById('saveme-fill').style.width = Math.max(0, (saveMeTimer / 4.0) * 100) + '%';
      if (saveMeTimer <= 0) finishRun();
    }

    SFX.tick(dt, gameState === 'playing');
    updateRunnerAndCamera(dt);
    renderer.render(scene, camera);
  }

  // ==================== BOOTSTRAP ====================
  if (window.ArganSDK) {
    window.ArganSDK.init({
      gameId: 'subway-surfers',
      gameName: 'Subway Surfers: Argan Metro',
      runtime: 'html5'
    });
  }
  loadProfileLocal();
  setupTitleWorld();
  if (window.ArganSDK && window.ArganSDK.cloudSave) {
    window.ArganSDK.cloudSave.load().then((data) => {
      if (data) {
        mergeProfile(data);
        applyCrewAndBoardVisuals(runner.parts);
        updateHud();
      }
    }).catch(() => {});
  }
  requestAnimationFrame(animate);
})();
