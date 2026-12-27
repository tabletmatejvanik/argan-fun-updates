// ============================================================================
// CYBER THEFT 3D: VULKAN / WEBGPU / THREE.JS PBR OPEN-WORLD ENGINE
// Real High-Res PBR Textures + Sliding Car Physics + Stunt Ramps + 6 Missions
// ============================================================================
(function () {
    'use strict';

    const GAME_NAME = 'Cyber Theft 3D';
    const ALLOWED_TIERS = ['pro', 'argan', 'ultra'];

    // DOM Elements
    const gpuBadge = document.getElementById('gpu-badge');
    const gfxSelect = document.getElementById('gfx-quality');
    const lvlUI = document.getElementById('lvl-ui');
    const cashUI = document.getElementById('cash-ui');
    const hpUI = document.getElementById('hp-ui');
    const wantedUI = document.getElementById('wanted-ui');
    const bestUI = document.getElementById('best-ui');
    const missionTxt = document.getElementById('mission-txt');
    const vehicleTxt = document.getElementById('vehicle-txt');
    const overlay = document.getElementById('gta-overlay');
    const proLockOverlay = document.getElementById('pro-lock-overlay');
    const ovTitle = document.getElementById('ov-title');
    const ovDesc = document.getElementById('ov-desc');
    const ovBtn = document.getElementById('ov-btn');
    const glCanvas = document.getElementById('glCanvas');
    const hudCanvas = document.getElementById('hud2dCanvas');
    const hctx = hudCanvas.getContext('2d');

    if (window.ArganSoundtrack) {
        window.ArganSoundtrack.init('synthwave', { button: document.getElementById('theft-music-btn') });
    }

    // Subscription Tier Check
    let hasProAccess = false;
    async function verifyTierAccess() {
        try {
            let user = window.ArganScoreAuth ? await window.ArganScoreAuth.getActiveUser() : null;
            if (!user) {
                const r = await fetch('/api/auth/session', { credentials: 'same-origin' });
                const d = await r.json();
                if (d.authenticated && d.user) user = d.user;
            }
            const tier = String((user && (user.subscription || user.subscription_tier)) || 'free').toLowerCase();
            if (ALLOWED_TIERS.includes(tier) || (user && user.is_admin)) {
                hasProAccess = true;
                proLockOverlay.classList.add('hidden');
            } else {
                hasProAccess = false;
                proLockOverlay.classList.remove('hidden');
            }
        } catch (_) {
            hasProAccess = true;
        }
    }
    verifyTierAccess();

    // ========================================================================
    // PROCEDURAL WEBAUDIO SOUND EFFECTS (ENGINE RPM, DRIFT, GUNS, EXPLOSIONS)
    // ========================================================================
    let audioCtx = null;
    let engineOsc = null, engineGain = null;
    function initAudio() {
        if (audioCtx) return;
        try {
            const AC = window.AudioContext || window.webkitAudioContext;
            if (!AC) return;
            audioCtx = new AC();
            engineOsc = audioCtx.createOscillator();
            engineGain = audioCtx.createGain();
            engineOsc.type = 'sawtooth';
            engineOsc.frequency.value = 55;
            engineGain.gain.value = 0.0;
            // Lowpass filter for warm V8 engine rumble
            const filter = audioCtx.createBiquadFilter();
            filter.type = 'lowpass';
            filter.frequency.value = 240;
            engineOsc.connect(filter);
            filter.connect(engineGain);
            engineGain.connect(audioCtx.destination);
            engineOsc.start();
        } catch (_) {}
    }

    function updateEngineSound(inCar, speed, nitro, drifting) {
        if (!audioCtx || !engineOsc || !engineGain) return;
        const now = audioCtx.currentTime;
        if (!inCar || !running) {
            engineGain.gain.setTargetAtTime(0.0, now, 0.08);
            return;
        }
        const gearRatio = (Math.abs(speed) % 18) / 18;
        const baseFreq = 48 + Math.abs(speed) * 2.4 + gearRatio * 38 + (nitro ? 35 : 0);
        engineOsc.frequency.setTargetAtTime(baseFreq, now, 0.05);
        engineGain.gain.setTargetAtTime(drifting ? 0.065 : 0.045, now, 0.06);
    }

    function playSfx(type) {
        if (!audioCtx) return;
        try {
            const now = audioCtx.currentTime;
            const osc = audioCtx.createOscillator();
            const g = audioCtx.createGain();
            osc.connect(g);
            g.connect(audioCtx.destination);
            if (type === 'shoot') {
                osc.type = 'square';
                osc.frequency.setValueAtTime(260, now);
                osc.frequency.exponentialRampToValueAtTime(55, now + 0.09);
                g.gain.setValueAtTime(0.09, now);
                g.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
                osc.start(now); osc.stop(now + 0.09);
            } else if (type === 'shotgun') {
                osc.type = 'sawtooth';
                osc.frequency.setValueAtTime(160, now);
                osc.frequency.exponentialRampToValueAtTime(32, now + 0.18);
                g.gain.setValueAtTime(0.14, now);
                g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
                osc.start(now); osc.stop(now + 0.18);
            } else if (type === 'explosion') {
                osc.type = 'sawtooth';
                osc.frequency.setValueAtTime(110, now);
                osc.frequency.exponentialRampToValueAtTime(18, now + 0.45);
                g.gain.setValueAtTime(0.22, now);
                g.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
                osc.start(now); osc.stop(now + 0.45);
            } else if (type === 'cash') {
                osc.type = 'sine';
                osc.frequency.setValueAtTime(587.33, now);
                osc.frequency.setValueAtTime(880, now + 0.07);
                g.gain.setValueAtTime(0.08, now);
                g.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
                osc.start(now); osc.stop(now + 0.22);
            } else if (type === 'stunt') {
                osc.type = 'triangle';
                osc.frequency.setValueAtTime(440, now);
                osc.frequency.exponentialRampToValueAtTime(880, now + 0.28);
                g.gain.setValueAtTime(0.1, now);
                g.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
                osc.start(now); osc.stop(now + 0.3);
            }
        } catch (_) {}
    }

    // ========================================================================
    // THREE.JS PBR SCENE, REAL PNG TEXTURES, SHADOWS & LIGHTING
    // ========================================================================
    const W = window.createCyberTheftWorld(gpuBadge, gfxSelect, glCanvas);
    const { BLOCK, GRID, WORLD, HALF_WORLD, initThreeEngine, buildCity, createCarMeshGroup, createCharacterMeshGroup, spawnEntities, resolveWorldCollisions, getVehiclePhysics } = W;
    // GAME STATE, WEAPONS, SCORE POPUPS & 6 GTA MISSIONS
    // ========================================================================
    let streetLevel = Math.max(1, Math.min(100, parseInt(localStorage.getItem('argan_theft_lvl') || '1', 10) || 1));
        if (window.ArganScoreAuth && typeof window.ArganScoreAuth.loadSave === 'function') {
            window.ArganScoreAuth.loadSave(GAME_NAME).then(info => {
                if (!info || !info.authenticated) return;
                if (info.save_data && typeof info.save_data === 'object') {
                    const srvLvl = Math.max(1, Math.min(100, parseInt(info.save_data.level, 10) || 1));
                    streetLevel = Math.max(streetLevel, srvLvl);
                    try { localStorage.setItem('argan_theft_lvl', String(streetLevel)); } catch (_) {}
                } else {
                    streetLevel = 1; bestScore = 0;
                    try { localStorage.removeItem('argan_theft_lvl'); localStorage.removeItem('argan_theft_best'); } catch (_) {}
                }
                if (typeof lvlUI !== 'undefined' && lvlUI) lvlUI.textContent = `${streetLevel}/100`;
                if (typeof bestUI !== 'undefined' && bestUI) bestUI.textContent = bestScore;
            }).catch(() => {});
        }
    let bestScore = parseInt(localStorage.getItem('argan_theft_best') || '0', 10);
    bestUI.textContent = bestScore;
    lvlUI.textContent = `${streetLevel}/100`;

    let running = false;
    let cash = 0, hp = 100, wanted = 0, wantedTimer = 0, camMode = 0; // 0: FPV, 1: 3RD Chase, 2: High Tactical
    let player = { x: HALF_WORLD, z: HALF_WORLD, yaw: 0, car: null, fireCd: 0, walkPhase: 0 };
    let camYaw = 0, camPitch = 0, lastCamFov = 72;
    let recoilKick = 0, flashTimer = 0, mouseLookActiveAt = -10;
    let dragLook = false, lastPtrX = 0, lastPtrY = 0;
    const gfxCamBtn = document.getElementById('gfx-cam-btn');
    const CAM_LABELS = ['CAM: FPV', 'CAM: 3RD', 'CAM: HIGH'];
    function syncCamBtn() {
        if (!gfxCamBtn) return;
        gfxCamBtn.textContent = CAM_LABELS[camMode] || 'CAM: FPV';
        gfxCamBtn.classList.toggle('active', camMode === 0);
    }
    function cycleCameraMode() {
        camMode = (camMode + 1) % 3;
        if (camMode !== 0 && document.pointerLockElement === glCanvas && document.exitPointerLock) {
            try { document.exitPointerLock(); } catch (_) {}
        }
        if (camMode === 0 && player.car) {
            camYaw = player.car.yaw;
            camPitch = -0.02;
        }
        syncCamBtn();
    }
    if (gfxCamBtn) gfxCamBtn.addEventListener('click', () => cycleCameraMode());
    syncCamBtn();
    let titleUnlocked = false;
    let bannerText = '', bannerTimer = 0, bannerColor = '#00ff88';
    let driftScoreAccum = 0;
    let comboMult = 1, comboTimer = 0;

    function triggerCombo(points) {
        comboTimer = 6.5;
        const gained = Math.round(points * comboMult);
        cash += gained;
        if (comboMult < 5) comboMult++;
        return gained;
    }

    function showBanner(txt, col = '#00ff88', dur = 2.2) {
        bannerText = txt;
        bannerColor = col;
        bannerTimer = dur;
    }

    const WEAPONS = [
        { name: 'Pistol', cd: 0.20, spd: 105, dmg: 1, spread: 0.02, count: 1, explosive: false, piercing: false, col: 0xffea00 },
        { name: 'Uzi SMG', cd: 0.075, spd: 112, dmg: 1, spread: 0.08, count: 1, explosive: false, piercing: false, col: 0x00f0ff },
        { name: 'Shotgun', cd: 0.50, spd: 95, dmg: 1, spread: 0.20, count: 6, explosive: false, piercing: false, col: 0xff8800 },
        { name: 'M4 Rifle', cd: 0.10, spd: 130, dmg: 2, spread: 0.025, count: 1, explosive: false, piercing: false, col: 0x00ff66 },
        { name: 'RPG-7', cd: 0.85, spd: 72, dmg: 8, spread: 0.01, count: 1, explosive: true, piercing: false, col: 0xff2222 },
        { name: 'Railgun', cd: 0.55, spd: 210, dmg: 10, spread: 0.002, count: 1, explosive: false, piercing: true, col: 0x00f0ff },
        { name: 'Minigun', cd: 0.04, spd: 145, dmg: 1.5, spread: 0.085, count: 2, explosive: false, piercing: false, col: 0xffbe0b }
    ];
    let curWeapon = 0;

    window.selectWeapon = function (idx) {
        curWeapon = Math.max(0, Math.min(WEAPONS.length - 1, idx));
        const w = WEAPONS[curWeapon];
        if (W.fpvAccentMat) W.fpvAccentMat.color.setHex(w.col);
        if (W.fpvBarrel) {
            const barrelScales = [
                [0.85, 0.72, 0.85], // Pistol
                [0.95, 0.90, 0.95], // Uzi
                [1.40, 1.15, 1.40], // Shotgun
                [1.00, 1.35, 1.00], // M4
                [2.10, 1.45, 2.10], // RPG-7
                [1.25, 1.65, 1.25], // Railgun
                [1.85, 1.55, 1.85]  // Minigun
            ];
            const bs = barrelScales[curWeapon] || [1, 1, 1];
            W.fpvBarrel.scale.set(bs[0], bs[1], bs[2]);
        }
        document.querySelectorAll('.wpn-btn').forEach(b => {
            const active = parseInt(b.dataset.w, 10) === curWeapon;
            b.style.borderColor = active ? '#ffbe0b' : 'var(--cyan)';
            b.style.color = active ? '#ffbe0b' : 'var(--cyan)';
            b.style.background = active ? 'rgba(255,190,11,0.2)' : 'rgba(0,240,255,0.1)';
        });
    };

    window.bribePolice = function () {
        if (!running || cash < 500 || (wanted === 0 && hp >= 100)) return;
        cash -= 500;
        wanted = 0;
        wantedTimer = 0;
        hp = Math.min(100, hp + 60);
        for (let i = W.cars.length - 1; i >= 0; i--) {
            if (W.cars[i].isPolice && W.cars[i] !== player.car) {
                W.entityGroup.remove(W.cars[i].meshData.group);
                W.cars.splice(i, 1);
            }
        }
        if (W.chopper) {
            W.entityGroup.remove(W.chopper.group);
            W.chopper = null;
        }
        showBanner('🧽 POLICIE UPLACENA & +60 HP!', '#00ff88', 2.0);
        playSfx('cash');
    };

    let mission = {
        type: 'car_heist', x: HALF_WORLD + BLOCK * 2, z: HALF_WORLD + BLOCK * 2,
        progress: 0, goal: 1, targetCar: null, targetBoss: null, items: []
    };

    function randomRoadIntersection(minB = 2, maxB = 4) {
        const sx = (Math.floor(Math.random() * (maxB - minB + 1)) + minB) * (Math.random() < 0.5 ? 1 : -1);
        const sz = (Math.floor(Math.random() * (maxB - minB + 1)) + minB) * (Math.random() < 0.5 ? 1 : -1);
        const gx = Math.max(2, Math.min(GRID - 2, Math.round(player.x / BLOCK) + sx));
        const gz = Math.max(2, Math.min(GRID - 2, Math.round(player.z / BLOCK) + sz));
        return { x: gx * BLOCK, z: gz * BLOCK };
    }

    function updateMissionHUD() {
        const p = `🎯 Mise ${streetLevel}/100`;
        if (mission.type === 'car_heist') {
            if (player.car === mission.targetCar) {
                missionTxt.textContent = `${p} [KRÁDEŽ AUTA]: Odvez zlatý VIP supersport do zeleného majáku!`;
            } else {
                missionTxt.textContent = `${p} [KRÁDEŽ AUTA]: Sleduj 3D šipky ke zlatému VIP autu, nasedni (E) a doruč ho!`;
            }
        } else if (mission.type === 'vip_bounty') {
            missionTxt.textContent = `${p} [NÁJEMNÝ VRAH]: Zlikviduj bose syndikátu v červeném majáku!`;
        } else if (mission.type === 'cash_briefcases') {
            missionTxt.textContent = `${p} [KURÝR]: Posbírej zářící kyber-kufříky (${mission.progress}/${mission.goal})!`;
        } else if (mission.type === 'police_rampage') {
            missionTxt.textContent = `${p} [ČISTKA]: Znič policejní vozy (${mission.progress}/${mission.goal}) střelbou, sudy nebo RPG!`;
        } else if (mission.type === 'street_sprint') {
            missionTxt.textContent = `${p} [POULIČNÍ ZÁVOD]: Projeď autem kontrolními majáky (${mission.progress}/${mission.goal})!`;
        } else if (mission.type === 'wanted_escape') {
            missionTxt.textContent = `${p} [ÚNIK ★3]: Unikni SWAT hlídkám a vrtulníku do zelené zóny!`;
        }
    }

    function clearMissionProps() {
        if (mission.items) {
            for (const it of mission.items) {
                if (it.mesh) W.entityGroup.remove(it.mesh);
            }
        }
        if (mission.vipMarker) {
            W.entityGroup.remove(mission.vipMarker);
            mission.vipMarker = null;
        }
    }

    function pickNextMission() {
        clearMissionProps();
        const types = ['car_heist', 'vip_bounty', 'cash_briefcases', 'police_rampage', 'street_sprint', 'wanted_escape'];
        const type = types[(streetLevel - 1) % types.length];
        const pt = randomRoadIntersection(2, 4);
        mission = { type, x: pt.x, z: pt.z, progress: 0, goal: 1, targetCar: null, targetBoss: null, items: [], vipMarker: null };

        if (type === 'car_heist') {
            const cPos = randomRoadIntersection(1, 3);
            const dPos = randomRoadIntersection(3, 5);
            const vipMesh = createCarMeshGroup(0xffd700, false, 'vip');
            W.entityGroup.add(vipMesh.group);
            const vipCar = {
                x: cPos.x + 3.5, y: 0, z: cPos.z, vx: 0, vy: 0, vz: 0, yaw: 0,
                speed: 0, steerAngle: 0, wheelSpin: 0, pitch: 0, roll: 0,
                hp: 18, aiCruise: 0, isPolice: false, isMissionCar: true,
                maxSpd: 68, name: 'Pegassi Gold V12', meshData: vipMesh
            };
            W.cars.push(vipCar);
            const marker = new THREE.Mesh(
                new THREE.OctahedronGeometry(1.1, 0),
                new THREE.MeshBasicMaterial({ color: 0xffd700 })
            );
            W.entityGroup.add(marker);
            mission.vipMarker = marker;
            mission.targetCar = vipCar;
            mission.dropX = dPos.x;
            mission.dropZ = dPos.z;
            mission.x = vipCar.x;
            mission.z = vipCar.z;
        } else if (type === 'vip_bounty') {
            const bossChar = createCharacterMeshGroup(0xff1133, 1.45);
            W.entityGroup.add(bossChar.group);
            const boss = {
                x: pt.x, z: pt.z, vx: 3.5, vz: 3.5,
                hp: 6 + Math.floor(streetLevel / 18), phase: 0,
                isBoss: true, isGang: true, fireCd: 0.9, charData: bossChar
            };
            W.peds.push(boss);
            mission.targetBoss = boss;
        } else if (type === 'cash_briefcases') {
            mission.goal = 3;
            for (let k = 0; k < 3; k++) {
                const ip = randomRoadIntersection(1 + k, 2 + k);
                const m = new THREE.Mesh(
                    new THREE.BoxGeometry(1.4, 1.0, 0.5),
                    new THREE.MeshBasicMaterial({ color: 0x00f0ff })
                );
                m.position.set(ip.x, 1.3, ip.z);
                W.entityGroup.add(m);
                mission.items.push({ x: ip.x, z: ip.z, mesh: m });
            }
            mission.x = mission.items[0].x;
            mission.z = mission.items[0].z;
        } else if (type === 'police_rampage') {
            mission.goal = 2;
            if (wanted < 2) { wanted = 2; wantedTimer = 25; }
        } else if (type === 'street_sprint') {
            mission.goal = 3;
            for (let k = 0; k < 3; k++) {
                const cp = randomRoadIntersection(2 + k, 3 + k);
                const ring = new THREE.Mesh(
                    new THREE.TorusGeometry(3.5, 0.35, 8, 24),
                    new THREE.MeshBasicMaterial({ color: 0xffbe0b })
                );
                ring.position.set(cp.x, 3.2, cp.z);
                W.entityGroup.add(ring);
                mission.items.push({ x: cp.x, z: cp.z, mesh: ring });
            }
            mission.x = mission.items[0].x;
            mission.z = mission.items[0].z;
        } else if (type === 'wanted_escape') {
            wanted = Math.max(wanted, 3);
            wantedTimer = 28;
            const safe = randomRoadIntersection(3, 5);
            mission.x = safe.x;
            mission.z = safe.z;
        }
        updateMissionHUD();
    }

    function completeCurrentMission() {
        const reward = 600 + streetLevel * 45;
        cash += reward;
        playSfx('cash');
        showBanner(`🎯 MISE ${streetLevel} SPLNĚNA! +$${reward}`, '#00ff88', 2.8);
        spawnSparks(player.x, 2.2, player.z, 0x00ff88, 24);
        if (streetLevel < 100) streetLevel++;
        localStorage.setItem('argan_theft_lvl', String(streetLevel));
        if (streetLevel >= 100 && !titleUnlocked) {
            titleUnlocked = true;
            if (window.ArganScoreAuth) window.ArganScoreAuth.unlockTitle(GAME_NAME, 'beat_100');
        }
        if (window.ArganScoreAuth) window.ArganScoreAuth.saveProgress(GAME_NAME, { level: streetLevel, score: cash });
        pickNextMission();
    }

    function destroyCar(idx) {
        const c = W.cars[idx];
        if (!c || c === player.car) return;
        const wasPol = c.isPolice;
        const cx = c.x, cz = c.z;
        W.entityGroup.remove(c.meshData.group);
        W.cars.splice(idx, 1);
        playSfx('explosion');
        spawnSparks(cx, 1.8, cz, 0xff5500, 26);
        if (wasPol) {
            const pts = triggerCombo(300);
            showBanner(`💥 POLICEJNÍ VŮZ ZNIČEN! +$${pts} (${comboMult}×)`, '#ffbe0b', 2.0);
            if (mission.type === 'police_rampage') {
                mission.progress++;
                updateMissionHUD();
                if (mission.progress >= mission.goal) completeCurrentMission();
            }
        } else {
            triggerCombo(140);
        }
    }

    // ========================================================================
    // CONTROLS: PC 8-WAY WASD + MOUSE AIM & MOBILE 360° JOYSTICK + MULTI-TOUCH
    // ========================================================================
    const keys = {};
    let joyX = 0, joyY = 0, joyPointerId = null;
    let mouseDown = false, touchFire = false, mouseAimYaw = null;

    function toggleCar() {
        initAudio();
        if (player.car) {
            const c = player.car;
            if (c.meshData && c.meshData.group && c.meshData.group.userData) {
                c.meshData.group.userData.__isFPVCar = false;
            }
            // Test 4 candidate doors so player NEVER spawns inside a building!
            const candidates = [
                [c.x + Math.cos(c.yaw) * 3.2, c.z - Math.sin(c.yaw) * 3.2],
                [c.x - Math.cos(c.yaw) * 3.2, c.z + Math.sin(c.yaw) * 3.2],
                [c.x - Math.sin(c.yaw) * 3.8, c.z - Math.cos(c.yaw) * 3.8],
                [c.x + Math.sin(c.yaw) * 3.8, c.z + Math.cos(c.yaw) * 3.8]
            ];
            let chosen = candidates[0];
            for (const [tx, tz] of candidates) {
                const res = resolveWorldCollisions(tx, tz, 0.9);
                if (!res.hit) { chosen = [tx, tz]; break; }
            }
            const safe = resolveWorldCollisions(chosen[0], chosen[1], 0.9);
            player.x = safe.x;
            player.z = safe.z;
            player.yaw = c.yaw;
            player.car = null;
            camYaw = player.yaw;
            camPitch = 0;
            updateMissionHUD();
            return;
        }
        let best = null, bd = 8.5;
        for (const c of W.cars) {
            const d = Math.hypot(c.x - player.x, c.z - player.z);
            if (d < bd) { bd = d; best = c; }
        }
        if (best) {
            player.car = best;
            best.aiCruise = 0;
            best.y = best.y || 0;
            best.vy = best.vy || 0;
            camYaw = best.yaw;
            camPitch = -0.02;
            wanted = Math.min(5, wanted + 1);
            wantedTimer = 16;
            showBanner(`🏎️ ${best.name.toUpperCase()}`, '#00f0ff', 1.6);
            updateMissionHUD();
        }
    }

    const bulletGeo = new THREE.SphereGeometry(0.24, 8, 8);
    function shoot(isEnemy = false, ex = 0, ez = 0, eyaw = 0) {
        initAudio();
        if (!isEnemy) {
            if (player.fireCd > 0) return;
            const w = WEAPONS[curWeapon];
            player.fireCd = w.cd;
            playSfx(curWeapon === 2 ? 'shotgun' : 'shoot');
            const isFpv = camMode === 0;
            let yaw = isFpv ? camYaw : (player.car ? player.car.yaw : player.yaw);
            let pitch = isFpv ? camPitch : 0;
            if (!isFpv && !player.car && mouseAimYaw !== null && mouseDown) {
                yaw = mouseAimYaw;
                player.yaw = mouseAimYaw;
            }
            const sx = player.car ? player.car.x : player.x;
            const sz = player.car ? player.car.z : player.z;
            const sy = player.car ? ((player.car.y || 0) + 1.25) : 1.52;
            const spawnAhead = player.car ? 2.5 : (isFpv ? 1.15 : 1.8);
            recoilKick = Math.min(0.22, recoilKick + (w.explosive ? 0.14 : (w.count > 1 ? 0.09 : 0.06)));
            flashTimer = 0.05;
            for (let p = 0; p < w.count; p++) {
                const a = yaw + (Math.random() - 0.5) * w.spread;
                const pt = pitch + (isFpv ? (Math.random() - 0.5) * w.spread * 0.65 : 0);
                const cp = Math.cos(pt);
                const dirX = Math.sin(a) * cp;
                const dirY = Math.sin(pt);
                const dirZ = Math.cos(a) * cp;
                const bMesh = new THREE.Mesh(
                    bulletGeo,
                    new THREE.MeshBasicMaterial({ color: w.col })
                );
                if (w.explosive) bMesh.scale.set(2.0, 2.0, 2.0);
                else if (w.piercing) bMesh.scale.set(1.2, 1.2, 4.5);
                bMesh.rotation.set(-pt, a, 0, 'YXZ');
                bMesh.position.set(sx + dirX * spawnAhead, Math.max(0.4, sy + dirY * spawnAhead), sz + dirZ * spawnAhead);
                W.entityGroup.add(bMesh);
                W.bullets.push({
                    x: bMesh.position.x, y: bMesh.position.y, z: bMesh.position.z,
                    vx: dirX * w.spd, vy: dirY * w.spd, vz: dirZ * w.spd,
                    dmg: w.dmg, explosive: w.explosive, piercing: !!w.piercing, enemy: false,
                    col: w.col, life: w.explosive ? 1.8 : 1.25, mesh: bMesh
                });
            }
            if (wanted < 1) { wanted = 1; wantedTimer = 14; }
        } else {
            const bMesh = new THREE.Mesh(bulletGeo, new THREE.MeshBasicMaterial({ color: 0xff2244 }));
            bMesh.position.set(ex + Math.sin(eyaw) * 1.5, 1.35, ez + Math.cos(eyaw) * 1.5);
            W.entityGroup.add(bMesh);
            W.bullets.push({
                x: bMesh.position.x, y: 1.35, z: bMesh.position.z,
                vx: Math.sin(eyaw) * 58, vy: 0, vz: Math.cos(eyaw) * 58,
                dmg: 6, explosive: false, enemy: true,
                col: 0xff2244, life: 1.3, mesh: bMesh
            });
        }
    }

    const partGeo = new THREE.BoxGeometry(0.38, 0.38, 0.38);
    function spawnSparks(x, y, z, hexCol, count = 8) {
        const mat = new THREE.MeshBasicMaterial({ color: hexCol });
        for (let i = 0; i < count; i++) {
            const m = new THREE.Mesh(partGeo, mat);
            m.position.set(x, y, z);
            W.entityGroup.add(m);
            W.particles.push({
                x, y, z,
                vx: (Math.random() - 0.5) * 16,
                vy: 3 + Math.random() * 10,
                vz: (Math.random() - 0.5) * 16,
                life: 0.45 + Math.random() * 0.35,
                mesh: m
            });
        }
    }

    function explodeAt(ex, ez) {
        playSfx('explosion');
        spawnSparks(ex, 1.6, ez, 0xff6600, 32);
        // Chain-detonate nearby red fuel barrels!
        for (const br of W.barrels) {
            if (br.alive && Math.hypot(ex - br.x, ez - br.z) < 12) {
                br.alive = false;
                br.mesh.visible = false;
                setTimeout(() => explodeAt(br.x, br.z), 90);
            }
        }
        // Damage peds & boss
        for (let j = W.peds.length - 1; j >= 0; j--) {
            if (Math.hypot(ex - W.peds[j].x, ez - W.peds[j].z) < 12) {
                const dead = W.peds[j];
                spawnPickup(dead.x, dead.z, 100 + streetLevel * 8);
                W.entityGroup.remove(dead.charData.group);
                W.peds.splice(j, 1);
                wanted = Math.min(5, wanted + 1); wantedTimer = 15;
                if (dead.isBoss && mission.type === 'vip_bounty') completeCurrentMission();
            }
        }
        // Destroy nearby cars
        for (let j = W.cars.length - 1; j >= 0; j--) {
            const c = W.cars[j];
            if (c === player.car || c.isMissionCar) continue;
            if (Math.hypot(ex - c.x, ez - c.z) < 12) {
                destroyCar(j);
            }
        }
        // Check if explosion hits low-flying police helicopter!
        if (W.chopper && Math.hypot(ex - W.chopper.x, ez - W.chopper.z) < 18) {
            cash += 1500;
            showBanner('🚁 POLICEJNÍ VRTULNÍK SESTŘELEN! +$1500', '#ffbe0b', 3.0);
            spawnSparks(W.chopper.x, 16, W.chopper.z, 0xff4400, 35);
            W.entityGroup.remove(W.chopper.group);
            W.chopper = null;
        }
    }

    function spawnPickup(x, z, val) {
        const m = new THREE.Mesh(
            new THREE.BoxGeometry(0.85, 0.45, 0.55),
            new THREE.MeshBasicMaterial({ color: 0x00ff66 })
        );
        m.position.set(x, 0.7, z);
        W.entityGroup.add(m);
        W.pickups.push({ x, z, val, mesh: m });
    }

    // Input Event Listeners
    window.addEventListener('keydown', e => {
        keys[e.code] = true;
        if (e.code === 'KeyE' && running) toggleCar();
        if (e.code === 'KeyC' && running) cycleCameraMode();
        if (e.code === 'KeyB' && running) window.bribePolice();
        if (e.code >= 'Digit1' && e.code <= 'Digit7') window.selectWeapon(parseInt(e.code.slice(5), 10) - 1);
        if (e.code === 'Space' && running && !player.car) { e.preventDefault(); shoot(); }
    });
    window.addEventListener('keyup', e => { keys[e.code] = false; });
    window.addEventListener('blur', () => {
        for (const k in keys) keys[k] = false;
        joyX = 0; joyY = 0; mouseDown = false; touchFire = false; dragLook = false;
    });

    // Mobile Virtual 360° Thumbstick
    const joyZone = document.getElementById('joy-zone');
    const joyKnob = document.getElementById('joy-knob');
    function updateJoystick(e) {
        if (!joyZone || !joyKnob) return;
        const rect = joyZone.getBoundingClientRect();
        const cx = rect.left + rect.width * 0.5;
        const cy = rect.top + rect.height * 0.5;
        const maxR = rect.width * 0.38;
        let dx = e.clientX - cx;
        let dy = e.clientY - cy;
        const dist = Math.hypot(dx, dy);
        if (dist > maxR && dist > 0) {
            dx = (dx / dist) * maxR;
            dy = (dy / dist) * maxR;
        }
        joyX = dx / maxR;
        joyY = -dy / maxR;
        joyKnob.style.transform = `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px)`;
    }
    function resetJoystick() {
        joyPointerId = null; joyX = 0; joyY = 0;
        if (joyKnob) joyKnob.style.transform = 'translate(0px, 0px)';
    }
    if (joyZone) {
        joyZone.addEventListener('pointerdown', e => {
            e.preventDefault(); initAudio();
            joyPointerId = e.pointerId;
            try { joyZone.setPointerCapture(e.pointerId); } catch (_) {}
            updateJoystick(e);
        });
        joyZone.addEventListener('pointermove', e => {
            if (e.pointerId === joyPointerId) { e.preventDefault(); updateJoystick(e); }
        });
        joyZone.addEventListener('pointerup', e => { if (e.pointerId === joyPointerId) resetJoystick(); });
        joyZone.addEventListener('pointercancel', e => { if (e.pointerId === joyPointerId) resetJoystick(); });
    }

    function bindTouchHold(id, code) {
        const el = document.getElementById(id);
        if (!el) return;
        el.addEventListener('pointerdown', e => {
            e.preventDefault(); initAudio();
            try { el.setPointerCapture(e.pointerId); } catch (_) {}
            keys[code] = true; el.classList.add('active');
        });
        const rel = () => { keys[code] = false; el.classList.remove('active'); };
        el.addEventListener('pointerup', rel);
        el.addEventListener('pointercancel', rel);
        el.addEventListener('lostpointercapture', rel);
    }
    bindTouchHold('t-gas', 'ArrowUp');
    bindTouchHold('t-brake', 'ArrowDown');
    bindTouchHold('t-nitro', 'ShiftLeft');

    const tCarBtn = document.getElementById('t-car');
    if (tCarBtn) tCarBtn.addEventListener('pointerdown', e => { e.preventDefault(); if (running) toggleCar(); });
    const tCamBtn = document.getElementById('t-cam');
    if (tCamBtn) tCamBtn.addEventListener('pointerdown', e => { e.preventDefault(); if (running) cycleCameraMode(); });
    const tFireBtn = document.getElementById('t-fire');
    if (tFireBtn) {
        tFireBtn.addEventListener('pointerdown', e => {
            e.preventDefault(); initAudio();
            try { tFireBtn.setPointerCapture(e.pointerId); } catch (_) {}
            touchFire = true; tFireBtn.classList.add('active');
            if (running) shoot();
        });
        const endF = () => { touchFire = false; tFireBtn.classList.remove('active'); };
        tFireBtn.addEventListener('pointerup', endF);
        tFireBtn.addEventListener('pointercancel', endF);
        tFireBtn.addEventListener('lostpointercapture', endF);
    }

    function applyLookDelta(dx, dy) {
        const sens = player.car ? 0.0024 : 0.0028;
        camYaw -= dx * sens;
        camPitch = THREE.MathUtils.clamp(camPitch - dy * sens, -0.82, 0.82);
        mouseLookActiveAt = performance.now() / 1000;
    }
    function updateMouseAim(e) {
        const rect = glCanvas.getBoundingClientRect();
        const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        const ny = 1 - ((e.clientY - rect.top) / rect.height) * 2;
        if (Math.hypot(nx, ny) > 0.04) {
            // In +Z forward / -X right coordinates, screen-right (+nx) decrements yaw
            mouseAimYaw = camYaw - Math.atan2(nx, ny);
        }
    }
    document.addEventListener('mousemove', e => {
        if (!running || camMode !== 0) return;
        if (document.pointerLockElement === glCanvas) {
            applyLookDelta(e.movementX || 0, e.movementY || 0);
        }
    });
    glCanvas.addEventListener('pointermove', e => {
        if (!running) return;
        if (camMode === 0) {
            if (document.pointerLockElement !== glCanvas && dragLook) {
                applyLookDelta(e.clientX - lastPtrX, e.clientY - lastPtrY);
                lastPtrX = e.clientX; lastPtrY = e.clientY;
            }
        } else if (e.pointerType === 'mouse') {
            updateMouseAim(e);
        }
    });
    glCanvas.addEventListener('pointerdown', e => {
        if (!running) return;
        initAudio();
        if (camMode === 0) {
            if (e.pointerType === 'mouse' && document.pointerLockElement !== glCanvas && glCanvas.requestPointerLock) {
                try {
                    const pr = glCanvas.requestPointerLock();
                    if (pr && typeof pr.catch === 'function') pr.catch(() => {});
                } catch (_) {}
            }
            dragLook = true; lastPtrX = e.clientX; lastPtrY = e.clientY;
            if (e.button === 0) { mouseDown = true; shoot(); }
        } else {
            if (e.pointerType === 'mouse') updateMouseAim(e);
            mouseDown = true;
            shoot();
        }
    });
    window.addEventListener('pointerup', () => { mouseDown = false; dragLook = false; });

    function lerpAngle(a, b, t) {
        let d = ((b - a + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
        return a + d * t;
    }

    // ========================================================================
    // START GAME & MAIN PHYSICS LOOP
    // ========================================================================
    window.startGame = function () {
        if (!hasProAccess) return;
        initAudio();
        buildCity();
        spawnEntities();
        cash = 0; hp = 100; wanted = 0; wantedTimer = 0; camYaw = 0; camPitch = 0;
        recoilKick = 0; flashTimer = 0; dragLook = false;
        player = { x: HALF_WORLD, z: HALF_WORLD, yaw: 0, car: null, fireCd: 0, walkPhase: 0 };
        syncCamBtn();
        window.selectWeapon(curWeapon);
        pickNextMission();
        running = true;
        overlay.classList.add('hidden');
        showBanner('🚔 VÍTEJ V NEON CITY! NASEDNI DO AUTA (E)', '#00f0ff', 3.0);
        window.focus();
        if (window.ArganSoundtrack) window.ArganSoundtrack.start('synthwave');
    };

    const skidGeo = new THREE.PlaneGeometry(0.45, 1.4);
    skidGeo.rotateX(-Math.PI / 2);
    const skidMat = new THREE.MeshBasicMaterial({ color: 0x0a0c10, transparent: true, opacity: 0.65, depthWrite: false });

    function spawnPoliceChopper() {
        const g = new THREE.Group();
        const bodyMat = new THREE.MeshStandardMaterial({ color: 0x111a2e, metalness: 0.7, roughness: 0.2 });
        const body = new THREE.Mesh(new THREE.BoxGeometry(2.6, 2.0, 5.6), bodyMat);
        const tail = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.7, 5.2), bodyMat);
        tail.position.set(0, 0.4, -4.6);
        const rotor = new THREE.Mesh(new THREE.BoxGeometry(11.0, 0.12, 0.45), new THREE.MeshBasicMaterial({ color: 0xcbd5e1 }));
        rotor.position.set(0, 1.3, 0);
        // Volumetric searchlight cone
        const coneGeo = new THREE.ConeGeometry(7.5, 22, 16, 1, true);
        const coneMat = new THREE.MeshBasicMaterial({
            color: 0xdbeafe, transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false
        });
        const beam = new THREE.Mesh(coneGeo, coneMat);
        beam.position.set(0, -11, 0);
        g.add(body, tail, rotor, beam);
        W.entityGroup.add(g);
        W.chopper = { x: player.x + 35, z: player.z + 35, group: g, rotor, fireCd: 2.0 };
    }

    function updateGame(dt, nowSec) {
        if (!running) return;
        if (player.fireCd > 0) player.fireCd -= dt;
        if (bannerTimer > 0) bannerTimer -= dt;
        if (recoilKick > 0) recoilKick = Math.max(0, recoilKick - dt * 1.45);
        if (flashTimer > 0) flashTimer = Math.max(0, flashTimer - dt);

        if ((mouseDown || touchFire || (keys['Space'] && !player.car)) && player.fireCd <= 0) {
            shoot();
        }

        if (keys['KeyQ']) { camYaw += 2.2 * dt; mouseLookActiveAt = nowSec; }
        if (keys['KeyR']) { camYaw -= 2.2 * dt; mouseLookActiveAt = nowSec; }

        const up = keys['KeyW'] || keys['ArrowUp'];
        const dn = keys['KeyS'] || keys['ArrowDown'];
        const lf = keys['KeyA'] || keys['ArrowLeft'];
        const rt = keys['KeyD'] || keys['ArrowRight'];
        const handbrake = keys['Space'];
        const sprintOrNitro = keys['ShiftLeft'] || keys['ShiftRight'];

        if (player.car) {
            const c = player.car;
            const vp = getVehiclePhysics(c);
            const boost = sprintOrNitro ? 1.42 : 1.0;
            const throttle = (up ? 1 : 0) - (dn ? 1 : 0) + (Math.abs(joyY) > 0.12 ? joyY : 0);

            if (throttle > 0.08) {
                const tMag = Math.min(1, throttle);
                if (c.speed < -0.5) {
                    // Active braking from reverse
                    c.speed = Math.min(0, c.speed + vp.brake * tMag * dt);
                    c.pitch = THREE.MathUtils.lerp(c.pitch, -0.055, dt * 10);
                } else {
                    c.speed = Math.min(c.maxSpd * boost, c.speed + vp.accel * boost * tMag * dt);
                    c.pitch = THREE.MathUtils.lerp(c.pitch, -0.045, dt * 8);
                }
            } else if (throttle < -0.08) {
                const tMag = Math.min(1, -throttle);
                if (c.speed > 0.5) {
                    // Stronger hydraulic braking than acceleration
                    c.speed = Math.max(0, c.speed - vp.brake * tMag * dt);
                    c.pitch = THREE.MathUtils.lerp(c.pitch, 0.068, dt * 10);
                } else {
                    c.speed = Math.max(-vp.rev, c.speed - vp.accel * 0.65 * tMag * dt);
                    c.pitch = THREE.MathUtils.lerp(c.pitch, 0.035, dt * 8);
                }
            } else {
                c.speed *= Math.pow(vp.drag, dt);
                if (Math.abs(c.speed) < 0.12) c.speed = 0;
                c.pitch = THREE.MathUtils.lerp(c.pitch, 0, dt * 6);
            }

            let steer = (lf ? 1 : 0) - (rt ? 1 : 0) - (Math.abs(joyX) > 0.08 ? joyX : 0);
            steer = Math.max(-1, Math.min(1, steer));
            c.steerAngle = THREE.MathUtils.lerp(c.steerAngle, steer * 0.48, dt * 14);

            const isDrifting = handbrake && Math.abs(c.speed) > 12 && Math.abs(steer) > 0.1;
            if (Math.abs(c.speed) > 0.4) {
                const absSpd = Math.abs(c.speed);
                // Low-speed ramp + high-speed stability curve (no twitchy spin at 240 km/h!)
                const lowSpd = Math.min(1.0, absSpd / 10);
                const hiStable = 1.0 / (1.0 + Math.max(0, absSpd - 24) * 0.018);
                const turnRate = isDrifting ? vp.turn * 1.32 : vp.turn * hiStable;
                c.yaw += steer * turnRate * lowSpd * dt * (c.speed >= 0 ? 1 : -1);
                const leanAmp = vp.leanSign < 0 ? Math.min(0.38, absSpd * 0.0085) : Math.min(0.11, absSpd * 0.0024);
                c.roll = THREE.MathUtils.lerp(c.roll, vp.leanSign * steer * leanAmp, dt * 10);
            } else {
                c.roll = THREE.MathUtils.lerp(c.roll, 0, dt * 10);
            }

            if (handbrake && Math.abs(c.speed) > 1) {
                c.speed *= Math.pow(isDrifting ? 0.48 : 0.18, dt);
            }

            // Velocity vector with smooth lateral grip (or drift slide when handbraking)
            const targetVx = Math.sin(c.yaw) * c.speed;
            const targetVz = Math.cos(c.yaw) * c.speed;
            const grip = isDrifting ? vp.driftGrip : vp.grip;
            if (!Number.isFinite(c.vx)) c.vx = targetVx;
            if (!Number.isFinite(c.vz)) c.vz = targetVz;
            const gMix = 1 - Math.exp(-grip * dt);
            c.vx = THREE.MathUtils.lerp(c.vx, targetVx, gMix);
            c.vz = THREE.MathUtils.lerp(c.vz, targetVz, gMix);

            if (isDrifting && (c.y || 0) <= 0.1) {
                driftScoreAccum += Math.abs(c.speed) * dt * 2.5;
                if (driftScoreAccum > 50) {
                    const bonus = Math.round(driftScoreAccum);
                    cash += bonus;
                    driftScoreAccum = 0;
                    showBanner(`💨 DRIFT KING! +$${bonus}`, '#ff007f', 1.4);
                }
                spawnSparks(c.x, 0.25, c.z, 0xdbeafe, 1);
                if (W.skidmarks.length < 120) {
                    const sm = new THREE.Mesh(skidGeo, skidMat);
                    sm.position.set(c.x, 0.04, c.z);
                    sm.rotation.y = c.yaw;
                    W.entityGroup.add(sm);
                    W.skidmarks.push(sm);
                }
            }

            if (boost > 1 && Math.abs(c.speed) > 10) {
                spawnSparks(c.x - Math.sin(c.yaw) * 2.4, 0.5, c.z - Math.cos(c.yaw) * 2.4, 0x00f0ff, 1);
            }

            // Oriented Stunt Ramp riding & forward launch (matches visual rampMesh yaw!)
            let onRamp = false;
            c.y = c.y || 0;
            c.vy = c.vy || 0;
            if (c.y <= 3.6) {
                for (const r of W.ramps) {
                    const dx = c.x - r.x, dz = c.z - r.z;
                    const sinR = Math.sin(r.yaw), cosR = Math.cos(r.yaw);
                    const fwd = dx * sinR + dz * cosR;
                    const side = dx * cosR - dz * sinR;
                    if (Math.abs(side) < 2.95 && fwd > -4.85 && fwd < 4.95) {
                        const rampY = Math.max(0, (fwd + 4.75) * 0.315);
                        if (c.y <= rampY + 0.55) {
                            onRamp = true;
                            const fwdVel = c.vx * sinR + c.vz * cosR;
                            if (c.y < rampY) {
                                c.y = rampY;
                                c.pitch = THREE.MathUtils.lerp(c.pitch, -0.32, dt * 14);
                            }
                            if (fwdVel > 14 && fwd > 2.2) {
                                c.vy = Math.min(20, fwdVel * 0.40);
                                c.y = Math.max(c.y, rampY + 0.25);
                                cash += 500;
                                playSfx('stunt');
                                showBanner('🚀 MEGA STUNT JUMP! +$500', '#ffbe0b', 2.5);
                                onRamp = false;
                            }
                            break;
                        }
                    }
                }
            }

            // 3D Vertical Gravity for Stunt Jumps (nose pitches UP when rising!)
            if (!onRamp && (c.y > 0 || c.vy > 0)) {
                c.y += c.vy * dt;
                c.vy -= 28 * dt;
                c.pitch = THREE.MathUtils.clamp(-c.vy * 0.025, -0.35, 0.35);
                if (c.y <= 0) {
                    const impactVy = Math.abs(c.vy);
                    c.y = 0; c.vy = 0;
                    if (impactVy > 6) spawnSparks(c.x, 0.4, c.z, 0xffbe0b, 8);
                }
            }

            // Sub-stepped move & angle-aware wall impact (zero tunneling & zero snagging!)
            const stepDist = Math.hypot(c.vx * dt, c.vz * dt);
            const steps = Math.max(1, Math.min(4, Math.ceil(stepDist / 1.1)));
            const sdt = dt / steps;
            let hitWallOnce = false;
            for (let s = 0; s < steps; s++) {
                const nextX = c.x + c.vx * sdt;
                const nextZ = c.z + c.vz * sdt;
                if (c.y < 15) {
                    const col = resolveWorldCollisions(nextX, nextZ, vp.radius);
                    c.x = col.x; c.z = col.z;
                    if (col.hit) {
                        const vn = c.vx * col.nx + c.vz * col.nz;
                        if (vn < 0) {
                            const tx = -col.nz, tz = col.nx;
                            const vt = c.vx * tx + c.vz * tz;
                            const impact = -vn;
                            const rest = impact > 12 ? 0.18 : 0.06;
                            const fric = impact > 18 ? 0.72 : 0.94;
                            c.vx = col.nx * (impact * rest) + tx * (vt * fric);
                            c.vz = col.nz * (impact * rest) + tz * (vt * fric);
                            const fwdX = Math.sin(c.yaw), fwdZ = Math.cos(c.yaw);
                            c.speed = c.vx * fwdX + c.vz * fwdZ;
                            if (!hitWallOnce && impact > 9) {
                                hitWallOnce = true;
                                spawnSparks(c.x, 0.8 + c.y, c.z, 0xffaa00, 4);
                                if (impact > 28) hp = Math.max(0, hp - (impact - 28) * 0.22);
                            }
                        }
                    }
                } else {
                    c.x = nextX; c.z = nextZ;
                }
            }

            // Mass-based 2D impulse collision for Car-to-Car ramming
            for (let j = W.cars.length - 1; j >= 0; j--) {
                const oc = W.cars[j];
                if (oc === c) continue;
                if (Math.abs((c.y || 0) - (oc.y || 0)) > 2.2) continue;
                const ovp = getVehiclePhysics(oc);
                const minDist = vp.radius + ovp.radius - 0.15;
                const dx = c.x - oc.x, dz = c.z - oc.z;
                const dist = Math.hypot(dx, dz);
                if (dist < minDist && dist > 0.01) {
                    const overlap = minDist - dist;
                    const nx = dx / dist, nz = dz / dist;
                    const invM1 = 1 / vp.mass, invM2 = 1 / ovp.mass;
                    const invSum = invM1 + invM2;
                    c.x += nx * overlap * (invM1 / invSum);
                    c.z += nz * overlap * (invM1 / invSum);
                    oc.x -= nx * overlap * (invM2 / invSum);
                    oc.z -= nz * overlap * (invM2 / invSum);

                    const ocVx = Number.isFinite(oc.vx) ? oc.vx : Math.sin(oc.yaw) * (oc.aiCruise || 0);
                    const ocVz = Number.isFinite(oc.vz) ? oc.vz : Math.cos(oc.yaw) * (oc.aiCruise || 0);
                    const rvx = c.vx - ocVx, rvz = c.vz - ocVz;
                    const relNormal = rvx * nx + rvz * nz;
                    if (relNormal < 0) {
                        const jImp = -(1 + 0.35) * relNormal / invSum;
                        c.vx += jImp * invM1 * nx;
                        c.vz += jImp * invM1 * nz;
                        oc.vx = ocVx - jImp * invM2 * nx;
                        oc.vz = ocVz - jImp * invM2 * nz;
                        const fwdX = Math.sin(c.yaw), fwdZ = Math.cos(c.yaw);
                        c.speed = c.vx * fwdX + c.vz * fwdZ;
                        const relSpd = -relNormal;
                        if (relSpd > 8) {
                            spawnSparks((c.x + oc.x) * 0.5, 0.9 + (c.y || 0), (c.z + oc.z) * 0.5, 0xffaa00, 6);
                            oc.hp = (oc.hp || 6) - relSpd * 0.22 * (vp.mass / Math.max(0.6, ovp.mass));
                            if (oc.hp <= 0 && !oc.isMissionCar) destroyCar(j);
                        }
                    }
                }
            }

            c.wheelSpin += (c.speed / vp.wheelR) * dt;
            player.x = c.x; player.z = c.z; player.yaw = c.yaw;
            if (Math.abs(c.speed) > 1.5 && (camMode !== 0 || nowSec - mouseLookActiveAt > 1.8)) {
                const targetCam = c.speed >= 0 ? c.yaw : c.yaw + Math.PI;
                camYaw = lerpAngle(camYaw, targetCam, 1 - Math.exp((camMode === 0 ? -7.0 : -5.2) * dt));
                if (camMode === 0) camPitch = THREE.MathUtils.lerp(camPitch, -0.02, 1 - Math.exp(-4.5 * dt));
            }
            updateEngineSound(true, c.speed, sprintOrNitro, isDrifting);
            vehicleTxt.textContent = `${c.isPolice ? '🚔 POLICE' : '🏎️ ' + c.name} | ${Math.round(Math.abs(c.speed) * 3.6)} KM/H`;
        } else {
            updateEngineSound(false, 0, false, false);
            let inFwd = (up ? 1 : 0) - (dn ? 1 : 0) + joyY;
            let inRight = (rt ? 1 : 0) - (lf ? 1 : 0) + joyX;
            const mag = Math.hypot(inFwd, inRight);
            if (camMode === 0) {
                player.yaw = camYaw;
            }
            if (mag > 0.08) {
                const normF = inFwd / Math.max(1, mag);
                const normR = inRight / Math.max(1, mag);
                const moveX = Math.sin(camYaw) * normF - Math.cos(camYaw) * normR;
                const moveZ = Math.cos(camYaw) * normF + Math.sin(camYaw) * normR;
                if (camMode !== 0) {
                    player.yaw = lerpAngle(player.yaw, Math.atan2(moveX, moveZ), 1 - Math.exp(-16 * dt));
                }
                const footSpd = (sprintOrNitro ? 21 : 14.5) * Math.min(1, mag);
                const col = resolveWorldCollisions(player.x + moveX * footSpd * dt, player.z + moveZ * footSpd * dt, 0.85);
                player.x = col.x;
                player.z = col.z;
                player.walkPhase += dt * (sprintOrNitro ? 18 : 13) * Math.min(1, mag);
                if (camMode !== 0 && inFwd > 0.2 && Math.abs(inRight) < 0.3 && !mouseDown) {
                    camYaw = lerpAngle(camYaw, player.yaw, 1 - Math.exp(-2.4 * dt));
                }
            }
            if (camMode !== 0 && mouseDown && mouseAimYaw !== null) {
                player.yaw = lerpAngle(player.yaw, mouseAimYaw, 1 - Math.exp(-24 * dt));
            }
            vehicleTxt.textContent = sprintOrNitro ? 'BĚH (SPRINT) | 21 KM/H' : 'PĚŠKY | 0 KM/H';
        }

        const pCarY = player.car ? (player.car.y || 0) : 0;

        // Check Explosive Barrels (Ramming by car, ground-height guarded!)
        if (player.car && pCarY < 2.2 && Math.abs(player.car.speed) > 10) {
            for (const br of W.barrels) {
                if (br.alive && Math.hypot(player.x - br.x, player.z - br.z) < 2.8) {
                    br.alive = false;
                    br.mesh.visible = false;
                    explodeAt(br.x, br.z);
                }
            }
        }

        // Combo Multiplier Timer Decay
        if (comboTimer > 0) {
            comboTimer -= dt;
            if (comboTimer <= 0) comboMult = 1;
        }

        // Check Park Repair / Armor Pickups
        for (const rp of W.repairPickups) {
            if (rp.cd > 0) {
                rp.cd -= dt;
                rp.mesh.visible = rp.cd <= 0;
                continue;
            }
            rp.mesh.rotation.y += dt * 2.5;
            if (pCarY < 2.5 && Math.hypot(player.x - rp.x, player.z - rp.z) < 3.6 && hp < 100) {
                hp = 100;
                if (player.car) player.car.hp = 16;
                rp.cd = 18;
                rp.mesh.visible = false;
                playSfx('cash');
                showBanner('🔧 OPRAVA VOZU & 100% ZDRAVÍ!', '#00ff88', 2.0);
            }
        }

        // Check Pay 'n' Spray / Neon Customs Garages
        const sprayCols = [0x00f0ff, 0xff007f, 0xffbe0b, 0x00ff88, 0xa855f7, 0xff5500];
        for (const g of W.garages) {
            if (g.cd > 0) {
                g.cd -= dt;
                continue;
            }
            if (player.car && pCarY < 2.5 && Math.hypot(player.x - g.x, player.z - g.z) < 5.4) {
                g.cd = 15;
                hp = 100;
                player.car.hp = 18;
                wanted = 0;
                wantedTimer = 0;
                if (player.car.meshData && player.car.meshData.bodyMat) {
                    const nextHex = sprayCols[Math.floor(Math.random() * sprayCols.length)];
                    player.car.meshData.bodyMat.color.setHex(nextHex);
                }
                playSfx('stunt');
                showBanner('🎨 PAY \'N\' SPRAY: NOVÝ NEON LAK, 100% HP & 0★!', '#00f0ff', 2.6);
            }
        }

        // Escalating Wanted Levels & Police Helicopter
        if (wanted > 0) {
            wantedTimer -= dt;
            if (wantedTimer <= 0) { wanted = Math.max(0, wanted - 1); wantedTimer = 14; }
            const targetPolice = wanted + (wanted >= 3 ? 1 : 0);
            if (W.cars.filter(c => c.isPolice).length < targetPolice) {
                const role = wanted >= 5 ? 'tank' : (wanted >= 4 ? 'fbi' : (wanted >= 3 ? 'swat' : 'patrol'));
                const roleHex = role === 'tank' ? 0x3b5323 : (role === 'fbi' ? 0x111827 : (role === 'swat' ? 0x1e3a8a : 0x1d4ed8));
                const roleName = role === 'tank' ? 'Cyber Tank ★5' : (role === 'fbi' ? 'FBI Interceptor ★4' : (role === 'swat' ? 'SWAT Enforcer ★3' : 'Police Cruiser'));
                const pMesh = createCarMeshGroup(roleHex, true, role);
                W.entityGroup.add(pMesh.group);
                const spawnPt = resolveWorldCollisions(
                    player.x + (Math.random() < 0.5 ? 65 : -65),
                    player.z + (Math.random() < 0.5 ? 65 : -65),
                    2.0
                );
                W.cars.push({
                    x: spawnPt.x, y: 0, z: spawnPt.z, vx: 0, vy: 0, vz: 0,
                    yaw: 0, speed: 24, steerAngle: 0, wheelSpin: 0, pitch: 0, roll: 0,
                    hp: role === 'tank' ? 14 : 6, aiCruise: 0,
                    isPolice: true, policeRole: role,
                    maxSpd: 44 + wanted * 3, name: roleName, meshData: pMesh
                });
            }
            if (wanted >= 3 && !W.chopper) spawnPoliceChopper();
        } else if (W.chopper) {
            W.entityGroup.remove(W.chopper.group);
            W.chopper = null;
        }

        if (W.chopper) {
            W.chopper.x = THREE.MathUtils.lerp(W.chopper.x, player.x + Math.sin(nowSec * 0.9) * 16, dt * 1.8);
            W.chopper.z = THREE.MathUtils.lerp(W.chopper.z, player.z + Math.cos(nowSec * 0.9) * 16, dt * 1.8);
            W.chopper.group.position.set(W.chopper.x, 23 + Math.sin(nowSec * 2.5) * 1.2, W.chopper.z);
            W.chopper.group.rotation.y = Math.atan2(player.x - W.chopper.x, player.z - W.chopper.z);
            W.chopper.rotor.rotation.y += dt * 22;
        }

        // Update AI Traffic & Police Cruisers (with ram knockback & tangent obstacle steering!)
        for (let ci = 0; ci < W.cars.length; ci++) {
            const c = W.cars[ci];
            const vp = getVehiclePhysics(c);
            if (c !== player.car) {
                // Apply residual impulse knockback from player ramming
                const kbSpd = Math.hypot(c.vx || 0, c.vz || 0);
                if (kbSpd > 0.4) {
                    const kbCol = resolveWorldCollisions(c.x + c.vx * dt, c.z + c.vz * dt, vp.radius);
                    c.x = kbCol.x; c.z = kbCol.z;
                    const decay = Math.exp(-4.5 * dt);
                    if (kbCol.hit) {
                        const vn = c.vx * kbCol.nx + c.vz * kbCol.nz;
                        if (vn < 0) { c.vx -= 1.2 * vn * kbCol.nx; c.vz -= 1.2 * vn * kbCol.nz; }
                    }
                    c.vx *= decay; c.vz *= decay;
                }
                if (c.isPolice && wanted > 0) {
                    const dx = player.x - c.x, dz = player.z - c.z;
                    const dist = Math.hypot(dx, dz) || 1;
                    const desiredYaw = Math.atan2(dx, dz);
                    c.yaw = lerpAngle(c.yaw, desiredYaw, dt * 5);
                    const spd = 23 + wanted * 2.5;
                    c.wheelSpin += (spd / vp.wheelR) * dt;
                    const col = resolveWorldCollisions(c.x + Math.sin(c.yaw) * spd * dt, c.z + Math.cos(c.yaw) * spd * dt, vp.radius);
                    c.x = col.x; c.z = col.z;
                    if (col.hit) {
                        // Slide along wall tangent oriented toward player
                        const t1x = -col.nz, t1z = col.nx;
                        const sign = (t1x * dx + t1z * dz) >= 0 ? 1 : -1;
                        c.yaw = lerpAngle(c.yaw, Math.atan2(t1x * sign, t1z * sign), dt * 10);
                    }
                    if (dist < 3.4 && pCarY < 2.2) hp -= (10 + Math.min(14, streetLevel * 0.15)) * dt;
                } else if (c.aiCruise > 0) {
                    c.wheelSpin += (c.aiCruise / vp.wheelR) * dt;
                    const col = resolveWorldCollisions(c.x + Math.sin(c.yaw) * c.aiCruise * dt, c.z + Math.cos(c.yaw) * c.aiCruise * dt, vp.radius);
                    if (!col.hit) {
                        c.x = col.x; c.z = col.z;
                    } else {
                        c.yaw += Math.PI * 0.5;
                    }
                }
                // Simple AI-to-AI separation so traffic cars don't ghost through each other
                for (let oi = ci + 1; oi < W.cars.length; oi++) {
                    const oc = W.cars[oi];
                    if (oc === player.car) continue;
                    const dx = c.x - oc.x, dz = c.z - oc.z;
                    const dist = Math.hypot(dx, dz);
                    if (dist < 3.6 && dist > 0.01) {
                        const push = (3.6 - dist) * 0.5;
                        const nx = dx / dist, nz = dz / dist;
                        c.x += nx * push; c.z += nz * push;
                        oc.x -= nx * push; oc.z -= nz * push;
                    }
                }
            }
            // Sync 3D Car Mesh & Rotating/Steering Wheels
            const g = c.meshData.group;
            g.position.set(c.x, c.y || 0, c.z);
            g.rotation.set(c.pitch || 0, c.yaw, c.roll || 0, 'YXZ');
            for (const w of c.meshData.wheels) {
                w.tire.rotation.x = c.wheelSpin;
                if (w.isFront) w.pivot.rotation.y = c === player.car ? c.steerAngle : 0;
            }
            if (c.isPolice && c.meshData.sirenLeft) {
                const fl = Math.sin(nowSec * 18) > 0;
                c.meshData.sirenLeft.material.color.setHex(fl ? 0xff1133 : 0x1144ff);
                c.meshData.sirenRight.material.color.setHex(fl ? 0x1144ff : 0xff1133);
            }
        }

        // Update Pedestrians & Armed Gang/Boss AI
        for (let pi = W.peds.length - 1; pi >= 0; pi--) {
            const p = W.peds[pi];
            p.phase += dt * 7;
            const col = resolveWorldCollisions(p.x + p.vx * dt, p.z + p.vz * dt, 0.7);
            if (!col.hit) {
                p.x = col.x; p.z = col.z;
            } else {
                p.vx *= -1; p.vz *= -1;
            }
            // Armed gang/boss fires back if player is close and wanted!
            const distToPlayer = Math.hypot(player.x - p.x, player.z - p.z);
            if ((p.isBoss || (p.isGang && wanted > 0)) && distToPlayer < 28) {
                p.fireCd = (p.fireCd || 1.2) - dt;
                if (p.fireCd <= 0) {
                    p.fireCd = p.isBoss ? 0.85 : 1.6;
                    shoot(true, p.x, p.z, Math.atan2(player.x - p.x, player.z - p.z));
                }
            }
            // Run-over by car (height-guarded for airborne jumps!)
            if (player.car && pCarY < 2.2 && Math.abs(player.car.speed) > 9 && distToPlayer < 2.3) {
                spawnSparks(p.x, 1.1, p.z, 0xff1144, 10);
                spawnPickup(p.x, p.z, 90 + streetLevel * 6);
                const wasBoss = p.isBoss;
                W.entityGroup.remove(p.charData.group);
                W.peds.splice(pi, 1);
                wanted = Math.min(5, wanted + 1); wantedTimer = 14;
                if (wasBoss && mission.type === 'vip_bounty') completeCurrentMission();
                continue;
            }
            // Sync 3D Character Mesh
            p.charData.group.position.set(p.x, 0, p.z);
            p.charData.group.rotation.y = Math.atan2(p.vx, p.vz);
            p.charData.leftLeg.rotation.x = Math.sin(p.phase) * 0.45;
            p.charData.rightLeg.rotation.x = -Math.sin(p.phase) * 0.45;
        }

        // 3D Bullets & Rockets (supports pitching up at helicopters & hitting ground!)
        for (let i = W.bullets.length - 1; i >= 0; i--) {
            const b = W.bullets[i];
            if (b.y === undefined) { b.y = 1.3; b.vy = 0; }
            b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; b.life -= dt;
            b.mesh.position.set(b.x, b.y, b.z);
            const wallHit = resolveWorldCollisions(b.x, b.z, 0.25).hit;
            const groundHit = b.y < 0.08;
            if (b.life <= 0 || wallHit || groundHit) {
                if (b.explosive) explodeAt(b.x, b.z);
                else spawnSparks(b.x, Math.max(0.2, b.y), b.z, b.col, 3);
                W.entityGroup.remove(b.mesh);
                W.bullets.splice(i, 1);
                continue;
            }
            if (b.enemy) {
                if (Math.hypot(b.x - player.x, b.z - player.z) < 1.8 && Math.abs(b.y - (pCarY + 1.3)) < 2.2) {
                    hp -= b.dmg;
                    spawnSparks(player.x, pCarY + 1.2, player.z, 0xff2244, 4);
                    W.entityGroup.remove(b.mesh);
                    W.bullets.splice(i, 1);
                }
                continue;
            }
            let hitObj = false;
            // Check Direct 3D Hit on Police Helicopter!
            if (W.chopper && Math.hypot(b.x - W.chopper.x, b.y - 23, b.z - W.chopper.z) < 5.5) {
                hitObj = true;
                spawnSparks(b.x, b.y, b.z, 0xffbe0b, 12);
                W.chopper.hp = (W.chopper.hp || 8) - b.dmg;
                if (b.explosive || W.chopper.hp <= 0) {
                    cash += 1500;
                    showBanner('🚁 POLICEJNÍ VRTULNÍK SESTŘELEN! +$1500', '#ffbe0b', 3.0);
                    spawnSparks(W.chopper.x, 23, W.chopper.z, 0xff4400, 35);
                    playSfx('explosion');
                    W.entityGroup.remove(W.chopper.group);
                    W.chopper = null;
                }
            }
            // Check Explosive Barrels
            if (!hitObj && b.y < 2.6) {
                for (const br of W.barrels) {
                    if (br.alive && Math.hypot(b.x - br.x, b.z - br.z) < 1.5) {
                        br.alive = false;
                        br.mesh.visible = false;
                        explodeAt(br.x, br.z);
                        hitObj = true;
                        break;
                    }
                }
            }
            // Check Peds
            if (!hitObj && b.y < 2.8) {
                for (let j = W.peds.length - 1; j >= 0; j--) {
                    if (Math.hypot(b.x - W.peds[j].x, b.z - W.peds[j].z) < 1.65) {
                        if (!b.piercing) hitObj = true;
                        if (b.explosive) { explodeAt(b.x, b.z); hitObj = true; break; }
                        W.peds[j].hp -= b.dmg;
                        spawnSparks(W.peds[j].x, b.y, W.peds[j].z, 0xff1144, 7);
                        if (W.peds[j].hp <= 0) {
                            const dead = W.peds[j];
                            triggerCombo(50);
                            spawnPickup(dead.x, dead.z, 85 + streetLevel * 6);
                            W.entityGroup.remove(dead.charData.group);
                            W.peds.splice(j, 1);
                            wanted = Math.min(5, wanted + 1); wantedTimer = 14;
                            if (dead.isBoss && mission.type === 'vip_bounty') completeCurrentMission();
                        }
                        if (!b.piercing) break;
                    }
                }
            }
            // Check Cars
            if (!hitObj) {
                for (let j = W.cars.length - 1; j >= 0; j--) {
                    const c = W.cars[j];
                    if (c !== player.car && Math.hypot(b.x - c.x, b.z - c.z) < 2.5 && Math.abs(b.y - ((c.y || 0) + 1.1)) < 1.8) {
                        hitObj = true;
                        if (b.explosive) { explodeAt(b.x, b.z); break; }
                        c.hp = (c.hp || 6) - b.dmg;
                        spawnSparks(b.x, b.y, b.z, 0xffaa00, 5);
                        if (c.hp <= 0 && !c.isMissionCar) destroyCar(j);
                        break;
                    }
                }
            }
            if (hitObj) {
                W.entityGroup.remove(b.mesh);
                W.bullets.splice(i, 1);
            }
        }

        // Cash Pickups
        for (let i = W.pickups.length - 1; i >= 0; i--) {
            const pk = W.pickups[i];
            pk.mesh.rotation.y += dt * 3;
            if (Math.hypot(player.x - pk.x, player.z - pk.z) < 3.8) {
                cash += pk.val;
                playSfx('cash');
                W.entityGroup.remove(pk.mesh);
                W.pickups.splice(i, 1);
            }
        }

        // Particles
        for (let i = W.particles.length - 1; i >= 0; i--) {
            const pt = W.particles[i];
            pt.x += pt.vx * dt; pt.y += pt.vy * dt; pt.z += pt.vz * dt;
            pt.vy -= 22 * dt; pt.life -= dt;
            pt.mesh.position.set(pt.x, pt.y, pt.z);
            if (pt.life <= 0 || pt.y < 0) {
                W.entityGroup.remove(pt.mesh);
                W.particles.splice(i, 1);
            }
        }

        // Evaluate 6 Mission Types
        if (mission.type === 'car_heist') {
            if (player.car === mission.targetCar) {
                mission.x = mission.dropX; mission.z = mission.dropZ;
                if (mission.vipMarker) mission.vipMarker.visible = false;
                if (Math.hypot(player.x - mission.dropX, player.z - mission.dropZ) < 8.5) {
                    mission.targetCar.isMissionCar = false;
                    completeCurrentMission();
                }
            } else if (mission.targetCar) {
                mission.x = mission.targetCar.x; mission.z = mission.targetCar.z;
                if (mission.vipMarker) {
                    mission.vipMarker.visible = true;
                    mission.vipMarker.position.set(mission.targetCar.x, 3.6 + Math.sin(nowSec * 6) * 0.4, mission.targetCar.z);
                    mission.vipMarker.rotation.y = nowSec * 3;
                }
            }
        } else if (mission.type === 'vip_bounty') {
            if (mission.targetBoss && W.peds.includes(mission.targetBoss)) {
                mission.x = mission.targetBoss.x; mission.z = mission.targetBoss.z;
            } else {
                completeCurrentMission();
            }
        } else if (mission.type === 'cash_briefcases') {
            for (let i = mission.items.length - 1; i >= 0; i--) {
                const it = mission.items[i];
                it.mesh.rotation.y += dt * 3;
                if (Math.hypot(player.x - it.x, player.z - it.z) < 4.5) {
                    cash += 250;
                    playSfx('cash');
                    W.entityGroup.remove(it.mesh);
                    mission.items.splice(i, 1);
                    mission.progress++;
                    updateMissionHUD();
                }
            }
            if (mission.items.length > 0) {
                mission.x = mission.items[0].x; mission.z = mission.items[0].z;
            } else {
                completeCurrentMission();
            }
        } else if (mission.type === 'police_rampage') {
            const nearestPol = W.cars.find(c => c.isPolice && c !== player.car);
            if (nearestPol) { mission.x = nearestPol.x; mission.z = nearestPol.z; }
            if (wanted === 0) { wanted = 2; wantedTimer = 20; }
        } else if (mission.type === 'street_sprint') {
            if (mission.items.length > 0) {
                const cp = mission.items[0];
                cp.mesh.rotation.y += dt * 2.5;
                mission.x = cp.x; mission.z = cp.z;
                if (player.car && Math.hypot(player.x - cp.x, player.z - cp.z) < 8.5) {
                    playSfx('stunt');
                    W.entityGroup.remove(cp.mesh);
                    mission.items.splice(0, 1);
                    mission.progress++;
                    updateMissionHUD();
                    if (mission.items.length === 0) completeCurrentMission();
                }
            }
        } else if (mission.type === 'wanted_escape') {
            if (wanted === 0 || Math.hypot(player.x - mission.x, player.z - mission.z) < 8.5) {
                wanted = 0;
                completeCurrentMission();
            }
        }

        // Sync Player On-Foot Mesh (hidden in 1st-person so torso/head never clip the lens)
        if (W.playerChar) {
            W.playerChar.group.visible = !player.car && camMode !== 0;
            W.playerChar.group.position.set(player.x, 0, player.z);
            W.playerChar.group.rotation.y = player.yaw;
            W.playerChar.leftLeg.rotation.x = Math.sin(player.walkPhase) * 0.45;
            W.playerChar.rightLeg.rotation.x = -Math.sin(player.walkPhase) * 0.45;
        }

        // Sync 3D Mission Sky Beacon & 3D Floating GPS Road Arrows
        if (W.missionBeaconMesh) {
            W.missionBeaconMesh.position.set(mission.x, 32, mission.z);
            const bHex = mission.type === 'vip_bounty' ? 0xff1144 :
                         (mission.type === 'car_heist' && player.car !== mission.targetCar ? 0xffd700 : 0x00ff88);
            W.missionBeaconMesh.material.color.setHex(bHex);
            const dirYaw = Math.atan2(mission.x - player.x, mission.z - player.z);
            for (let i = 0; i < W.gpsArrows.length; i++) {
                const d = (camMode === 0 ? 8.5 : 6.5) + i * 4.5;
                const gy = camMode === 0 ? 0.55 : 1.6;
                W.gpsArrows[i].position.set(
                    player.x + Math.sin(dirYaw) * d,
                    gy + Math.sin(nowSec * 5 - i) * 0.22,
                    player.z + Math.cos(dirYaw) * d
                );
                W.gpsArrows[i].rotation.y = dirYaw;
                W.gpsArrows[i].material.color.setHex(bHex);
            }
        }

        if (cash > bestScore) { bestScore = cash; localStorage.setItem('argan_theft_best', String(bestScore)); }
        if (hp <= 0) {
            hp = 0; running = false;
            updateEngineSound(false, 0, false, false);
            ovTitle.textContent = '🚓 WASTED / ZATČEN';
            ovDesc.innerHTML = `Dosáhl jsi úrovně <strong>${streetLevel}/100</strong> a vydělal <strong style="color:var(--green);">$${cash}</strong>!`;
            ovBtn.textContent = 'HRÁT ZNOVU';
            const box = document.getElementById('gta-auth-score-box');
            if (box && window.ArganScoreAuth) {
                box.style.display = 'block';
                window.ArganScoreAuth.renderScoreBox(box, {
                    gameName: GAME_NAME, getScore: () => cash, getSaveData: () => ({ level: streetLevel, score: cash })
                });
            }
            overlay.classList.remove('hidden');
        }

        lvlUI.textContent = `${streetLevel}/100`;
        cashUI.textContent = cash;
        hpUI.textContent = Math.ceil(hp);
        bestUI.textContent = bestScore;
        wantedUI.textContent = '★'.repeat(wanted) + '☆'.repeat(5 - wanted);
    }

    // ========================================================================
    // RENDER 3D SCENE & 2D MINIMAP RADAR + SPEEDOMETER + COMBO BANNERS
    // ========================================================================
    function renderScene(nowSec) {
        if (!W.renderer) return;

        // Keep __isFPVCar flag synced on every vehicle for CyberTheftGFX cockpit culling
        const fpvActiveCar = (camMode === 0 && player.car) ? player.car : null;
        for (let i = 0; i < W.cars.length; i++) {
            const g = W.cars[i].meshData && W.cars[i].meshData.group;
            if (g && g.userData) g.userData.__isFPVCar = (W.cars[i] === fpvActiveCar);
        }
        if (W.playerChar) W.playerChar.group.visible = !player.car && (camMode !== 0 || !running);

        // Adaptive FOV: wider cinematic feel in FPV cockpit/foot, tighter in chase/high views
        const targetFov = camMode === 0 ? (player.car ? 78 : 72) : 62;
        if (Math.abs(lastCamFov - targetFov) > 0.1) {
            lastCamFov = targetFov;
            W.camera.fov = targetFov;
            W.camera.updateProjectionMatrix();
        }

        const carY = player.car ? (player.car.y || 0) : 0;
        if (camMode === 0) {
            if (player.car) {
                const c = player.car;
                const vp = getVehiclePhysics(c);
                const sinY = Math.sin(c.yaw), cosY = Math.cos(c.yaw);
                const eyeX = c.x + sinY * vp.fpvZ;
                const eyeY = carY + vp.fpvY;
                const eyeZ = c.z + cosY * vp.fpvZ;
                const effPitch = THREE.MathUtils.clamp(camPitch - (c.pitch || 0) * 0.55, -0.75, 0.75);
                const cp = Math.cos(effPitch);
                W.camera.position.set(eyeX, eyeY, eyeZ);
                W.camera.lookAt(eyeX + Math.sin(camYaw) * cp * 20, eyeY + Math.sin(effPitch) * 20, eyeZ + Math.cos(camYaw) * cp * 20);
                // Apply subtle chassis lean/roll around local camera Z (negated since camera looks down -Z)
                W.camera.rotateZ(-(c.roll || 0) * (vp.leanSign < 0 ? 0.42 : 0.25));
                if (W.fpvWeaponGroup) W.fpvWeaponGroup.visible = false;
                if (W.fpvDashGroup) {
                    W.fpvDashGroup.visible = running && vp.radius > 1.3;
                    if (W.fpvWheel) W.fpvWheel.rotation.z = c.steerAngle * 2.4;
                    if (W.fpvDashLedMat) {
                        const pct = Math.min(1, Math.abs(c.speed) / Math.max(1, c.maxSpd));
                        W.fpvDashLedMat.color.setHex(pct > 0.78 ? 0xff007f : (pct > 0.45 ? 0xffbe0b : 0x00f0ff));
                    }
                }
            } else {
                const bobY = Math.sin(player.walkPhase) * 0.045;
                const bobX = Math.cos(player.walkPhase * 0.5) * 0.014;
                const eyeY = 1.74 + bobY;
                const cp = Math.cos(camPitch);
                W.camera.position.set(player.x, eyeY, player.z);
                W.camera.lookAt(player.x + Math.sin(camYaw) * cp * 20, eyeY + Math.sin(camPitch) * 20, player.z + Math.cos(camYaw) * cp * 20);
                if (W.fpvDashGroup) W.fpvDashGroup.visible = false;
                if (W.fpvWeaponGroup) {
                    W.fpvWeaponGroup.visible = running;
                    W.fpvWeaponGroup.position.set(0.24 + bobX, -0.19 + bobY * 0.35 - recoilKick * 0.05, -0.39 + recoilKick * 0.38);
                    W.fpvWeaponGroup.rotation.set(0.02 + recoilKick * 0.85, 0.08, -bobX * 1.4);
                    if (W.fpvFlash) W.fpvFlash.visible = flashTimer > 0;
                }
            }
        } else {
            if (W.fpvWeaponGroup) W.fpvWeaponGroup.visible = false;
            if (W.fpvDashGroup) W.fpvDashGroup.visible = false;
            const dist = player.car ? (camMode === 1 ? 15.5 : 23) : (camMode === 1 ? 11.5 : 17);
            const camH = player.car ? (camMode === 1 ? 7.2 : 13.5) : (camMode === 1 ? 6.2 : 10.5);
            W.camera.position.set(
                player.x - Math.sin(camYaw) * dist,
                camH + carY,
                player.z - Math.cos(camYaw) * dist
            );
            W.camera.lookAt(player.x + Math.sin(camYaw) * 4, 1.8 + carY, player.z + Math.cos(camYaw) * 4);
        }

        W.sunLight.position.set(player.x + 85, 140, player.z + 75);
        W.sunLight.target.position.set(player.x, 0, player.z);

        const lookYaw = player.car ? player.car.yaw : (camMode === 0 ? camYaw : player.yaw);
        W.playerSpotLight.position.set(player.x, 2.2 + carY, player.z);
        W.playerSpotLight.target.position.set(player.x + Math.sin(lookYaw) * 25, 0.2, player.z + Math.cos(lookYaw) * 25);

        W.renderer.render(W.scene, W.camera);

        // 2D HUD Overlay: Crosshair + Circular GTA Radar + Speedometer + Action Banner
        hctx.clearRect(0, 0, hudCanvas.width, hudCanvas.height);
        if (!running) return;

        // FPV Cyber Crosshair (center screen)
        if (camMode === 0) {
            const mx = hudCanvas.width * 0.5, my = hudCanvas.height * 0.5;
            hctx.save();
            if (!player.car) {
                const gap = 6 + recoilKick * 38;
                const len = 7;
                hctx.strokeStyle = 'rgba(0, 240, 255, 0.88)';
                hctx.lineWidth = 2;
                hctx.beginPath();
                hctx.moveTo(mx - gap - len, my); hctx.lineTo(mx - gap, my);
                hctx.moveTo(mx + gap, my); hctx.lineTo(mx + gap + len, my);
                hctx.moveTo(mx, my - gap - len); hctx.lineTo(mx, my - gap);
                hctx.moveTo(mx, my + gap); hctx.lineTo(mx, my + gap + len);
                hctx.stroke();
                hctx.fillStyle = '#ff007f';
                hctx.beginPath(); hctx.arc(mx, my, 2, 0, Math.PI * 2); hctx.fill();
            } else {
                hctx.strokeStyle = 'rgba(0, 240, 255, 0.45)';
                hctx.lineWidth = 1.5;
                hctx.beginPath(); hctx.arc(mx, my, 3.5, 0, Math.PI * 2); hctx.stroke();
            }
            hctx.restore();
        }

        // Action Banner Popup
        if (bannerTimer > 0 && bannerText) {
            hctx.save();
            hctx.font = '900 22px Orbitron, sans-serif';
            hctx.textAlign = 'center';
            hctx.shadowColor = '#000';
            hctx.shadowBlur = 10;
            hctx.fillStyle = bannerColor;
            hctx.fillText(bannerText, hudCanvas.width * 0.5, 54);
            hctx.restore();
        }

        // Circular GTA Radar Minimap (bottom-left)
        const cx = 74, cy = hudCanvas.height - 74, rad = 58;
        hctx.save();
        hctx.beginPath(); hctx.arc(cx, cy, rad, 0, Math.PI * 2); hctx.clip();
        hctx.fillStyle = 'rgba(8, 12, 26, 0.88)';
        hctx.fillRect(cx - rad, cy - rad, rad * 2, rad * 2);

        const scale = 0.65;
        hctx.fillStyle = '#2c3652';
        for (const b of W.buildings) {
            const rx = cx + (b.x - player.x) * scale;
            const ry = cy + (b.z - player.z) * scale;
            if (Math.abs(rx - cx) > rad + 20 || Math.abs(ry - cy) > rad + 20) continue;
            hctx.fillRect(rx - b.w * 0.5 * scale, ry - b.d * 0.5 * scale, b.w * scale, b.d * scale);
        }
        // Stunt Ramps on radar (cyan dots) & Pay 'n' Spray Garages (magenta dots)
        hctx.fillStyle = '#00f0ff';
        for (const r of W.ramps) {
            const rx = cx + (r.x - player.x) * scale, ry = cy + (r.z - player.z) * scale;
            hctx.fillRect(rx - 2, ry - 2, 4, 4);
        }
        hctx.fillStyle = '#ff007f';
        for (const g of W.garages) {
            const gx = cx + (g.x - player.x) * scale, gy = cy + (g.z - player.z) * scale;
            hctx.fillRect(gx - 3, gy - 3, 6, 6);
        }
        // Police Cruisers on radar
        for (const c of W.cars) {
            if (!c.isPolice) continue;
            const rx = cx + (c.x - player.x) * scale, ry = cy + (c.z - player.z) * scale;
            hctx.fillStyle = Math.sin(nowSec * 14) > 0 ? '#ff2244' : '#2288ff';
            hctx.beginPath(); hctx.arc(rx, ry, 3.8, 0, Math.PI * 2); hctx.fill();
        }
        // Mission Waypoint (clamped to radar edge so direction is always clear)
        let mdx = (mission.x - player.x) * scale, mdy = (mission.z - player.z) * scale;
        const mDist = Math.hypot(mdx, mdy);
        if (mDist > rad - 6 && mDist > 0) {
            mdx = (mdx / mDist) * (rad - 6);
            mdy = (mdy / mDist) * (rad - 6);
        }
        hctx.fillStyle = mission.type === 'vip_bounty' ? '#ff2a6d' : (mission.type === 'car_heist' && player.car !== mission.targetCar ? '#ffbe0b' : '#00ff88');
        hctx.beginPath(); hctx.arc(cx + mdx, cy + mdy, 5.5, 0, Math.PI * 2); hctx.fill();
        hctx.strokeStyle = '#ffffff'; hctx.lineWidth = 1.5; hctx.stroke();

        // Player Center Dot
        hctx.fillStyle = '#ff007f';
        hctx.beginPath(); hctx.arc(cx, cy, 4.5, 0, Math.PI * 2); hctx.fill();
        hctx.restore();

        hctx.strokeStyle = '#00f0ff'; hctx.lineWidth = 2.5;
        hctx.beginPath(); hctx.arc(cx, cy, rad, 0, Math.PI * 2); hctx.stroke();

        // Active Combo Multiplier Badge (top-right HUD)
        if (comboMult > 1 && comboTimer > 0) {
            hctx.save();
            hctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
            hctx.strokeStyle = '#ffbe0b';
            hctx.lineWidth = 2;
            hctx.fillRect(hudCanvas.width - 145, 16, 128, 36);
            hctx.strokeRect(hudCanvas.width - 145, 16, 128, 36);
            hctx.fillStyle = '#ffbe0b';
            hctx.font = '900 16px Orbitron, sans-serif';
            hctx.textAlign = 'center';
            hctx.fillText(`🔥 COMBO ${comboMult}×`, hudCanvas.width - 81, 40);
            hctx.restore();
        }

        // Speedometer Gauge when in a vehicle (bottom-right)
        if (player.car) {
            const kmh = Math.round(Math.abs(player.car.speed) * 3.6);
            const sx = hudCanvas.width - 78, sy = hudCanvas.height - 54;
            hctx.save();
            hctx.beginPath();
            hctx.arc(sx, sy, 44, Math.PI * 0.8, Math.PI * 2.2);
            hctx.strokeStyle = 'rgba(0,240,255,0.28)';
            hctx.lineWidth = 7;
            hctx.stroke();

            const pct = Math.min(1, kmh / 240);
            hctx.beginPath();
            hctx.arc(sx, sy, 44, Math.PI * 0.8, Math.PI * (0.8 + 1.4 * pct));
            hctx.strokeStyle = pct > 0.75 ? '#ff007f' : '#00f0ff';
            hctx.lineWidth = 7;
            hctx.stroke();

            hctx.fillStyle = '#ffffff';
            hctx.font = '900 18px Orbitron, sans-serif';
            hctx.textAlign = 'center';
            hctx.fillText(String(kmh), sx, sy + 4);
            hctx.font = '700 9px Orbitron, sans-serif';
            hctx.fillStyle = '#94a3b8';
            hctx.fillText('KM/H', sx, sy + 18);
            hctx.restore();
        }
    }

    initThreeEngine();
    buildCity();
    spawnEntities();

    let lastT = performance.now();
    function frame(now) {
        const dt = Math.min(0.05, (now - lastT) / 1000);
        lastT = now;
        updateGame(dt, now / 1000);
        renderScene(now / 1000);
        requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
})();
