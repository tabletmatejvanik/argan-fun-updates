(function () {
    'use strict';

    const GAME_NAME = 'Neon Rush';
    const canvas = document.getElementById('rushCanvas');
    const hudCanvas = document.getElementById('rushHudCanvas');
    const hudCtx = hudCanvas.getContext('2d');
    const canvasWrap = document.querySelector('.canvas-wrap');

    const overlay = document.getElementById('rush-overlay');
    const ovTitle = document.getElementById('ov-title');
    const ovDesc = document.getElementById('ov-desc');
    const ovBtn = document.getElementById('ov-btn');
    const scoreUI = document.getElementById('score-ui');
    const bananasUI = document.getElementById('bananas-ui');
    const bestUI = document.getElementById('best-ui');
    const feverFill = document.getElementById('fever-fill');
    const buffsUI = document.getElementById('active-buffs');

    const gpuPill = document.getElementById('gfx-gpu-pill');
    const rtBtn = document.getElementById('gfx-rt-btn');
    const blurBtn = document.getElementById('gfx-blur-btn');
    const lutBtn = document.getElementById('gfx-lut-btn');

    const FIXED_STEP = 1000 / 60;
    const PLAYER_Z = 0.08;
    const HIT_HALF_Z = 0.036;
    const LANE_SPACING = 2.55;
    const ROAD_W = 7.7;
    const Z_SCALE = 58.0;
    const Y_SCALE = 1.45;

    function toWorldX(laneFloat) { return (laneFloat - 1.0) * LANE_SPACING; }
    function toWorldZ(z) { return -((z - PLAYER_Z) * Z_SCALE); }
    function toWorldY(h) { return h * Y_SCALE; }

    // -------------------------------------------------------------------------
    // Audio (verbatim original synth SFX + ArganSoundtrack integration)
    // -------------------------------------------------------------------------
    let audioCtx = null;
    function ensureAudio() {
        if (!audioCtx) {
            const AC = window.AudioContext || window.webkitAudioContext;
            if (AC) audioCtx = new AC();
        }
        if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume();
    }
    function sfx(freq, type, dur, vol = 0.14, endFreq = null) {
        if (window.ArganSoundtrack && window.ArganSoundtrack.muted) return;
        ensureAudio();
        if (!audioCtx) return;
        const o = audioCtx.createOscillator();
        const g = audioCtx.createGain();
        o.type = type;
        o.frequency.setValueAtTime(freq, audioCtx.currentTime);
        if (endFreq !== null) o.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), audioCtx.currentTime + dur);
        g.gain.setValueAtTime(vol, audioCtx.currentTime);
        g.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + dur);
        o.connect(g);
        g.connect(audioCtx.destination);
        o.start();
        o.stop(audioCtx.currentTime + dur);
    }

    // -------------------------------------------------------------------------
    // Three.js Renderer & Next-Gen GFX Pipeline Init
    // -------------------------------------------------------------------------
    const GFX = window.NeonRushGFX;
    const renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: false,
        alpha: false,
        powerPreference: 'high-performance',
        preserveDrawingBuffer: false,
    });
    renderer.outputEncoding = THREE.LinearEncoding;
    renderer.toneMapping = THREE.NoToneMapping; // ACES handled in composite shader
    renderer.setClearColor(0x050516, 1);

    const gl = renderer.getContext();
    const gpuInfo = GFX.detectGPU(gl);
    const maxPR = gpuInfo.tier === 'ultra' ? 2.0 : (gpuInfo.tier === 'high' ? 1.75 : 1.35);
    const pixelRatio = Math.min(window.devicePixelRatio || 1, maxPR);
    renderer.setPixelRatio(pixelRatio);

    const scene = new THREE.Scene();
    let activeLutIdx = 0;
    const initLut = GFX.LUT_PRESETS[activeLutIdx];
    const fog = new THREE.FogExp2(initLut.fogHex, 0.0125);
    scene.fog = fog;

    const initialW = Math.max(320, Math.round(canvasWrap.clientWidth || 800));
    const initialH = Math.max(180, Math.round(canvasWrap.clientHeight || 460));
    const camera = new THREE.PerspectiveCamera(58, initialW / initialH, 0.2, 260);
    camera.position.set(0, 3.85, 6.9);
    camera.lookAt(0, 1.55, -18);

    renderer.setSize(initialW, initialH, false);
    hudCanvas.width = initialW;
    hudCanvas.height = initialH;

    // PMREM neon studio env map for true PBR reflections
    scene.environment = GFX.buildEnvMap(renderer);

    // Post-processing pipeline (Bloom + RT-Hybrid + Motion Blur + ACES + Grading)
    const post = GFX.createPostPipeline(renderer, initialW * pixelRatio, initialH * pixelRatio, gpuInfo);

    // GFX Modes
    let rtMode = 'auto'; // 'auto' | 'on' | 'off'
    let motionBlurOn = true;

    function isRTEnabled() {
        if (rtMode === 'on') return true;
        if (rtMode === 'off') return false;
        return Boolean(gpuInfo.rtCapable);
    }

    function refreshGFXControls() {
        const rtActive = isRTEnabled();
        post.uniforms.uRTEnabled.value = rtActive ? 1.0 : 0.0;
        post.uniforms.uMotionBlur.value = motionBlurOn ? 1.0 : 0.0;
        const lut = GFX.LUT_PRESETS[activeLutIdx];
        post.applyPreset(lut);
        fog.color.setHex(lut.fogHex);
        sky.uniforms.uZenith.value.setRGB(...lut.skyZenith);
        sky.uniforms.uHorizon.value.setRGB(...lut.skyHorizon);
        sky.uniforms.uSunColor.value.setRGB(...lut.sunColor);

        if (gpuPill) {
            const gpuTag = gpuInfo.shortName + (gpuInfo.hasWebGPU ? ' · WGPU' : '');
            gpuPill.textContent = `GPU: ${gpuTag}`;
            gpuPill.classList.toggle('hw-on', gpuInfo.rtCapable);
            gpuPill.title =
                `Renderer: ${gpuInfo.rawRenderer}\n` +
                `Tier: ${gpuInfo.tier.toUpperCase()} | WebGPU API: ${gpuInfo.hasWebGPU ? 'ano' : 'ne'}\n` +
                `Pozn.: Prohlížeč přes WebGL2 nemá přímý přístup k DXR/Vulkan RT jádrům; ` +
                `na podporovaných GPU (Adreno 640+, Intel Arc, NVIDIA, AMD, Apple) se automaticky ` +
                `zapíná GPU akcelerovaný RT-Hybrid (ray-marched odrazy mokré silnice + Fresnel + SDF contact AO).`;
        }
        if (rtBtn) {
            const label = rtMode === 'auto' ? `RT: AUTO (${rtActive ? 'ON' : 'OFF'})` : `RT: ${rtMode.toUpperCase()}`;
            rtBtn.textContent = label;
            rtBtn.classList.toggle('active', rtActive);
        }
        if (blurBtn) {
            blurBtn.textContent = `BLUR: ${motionBlurOn ? 'ON' : 'OFF'}`;
            blurBtn.classList.toggle('active', motionBlurOn);
        }
        if (lutBtn) {
            lutBtn.textContent = `LUT: ${lut.label}`;
        }
    }

    if (rtBtn) {
        rtBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            rtMode = rtMode === 'auto' ? 'on' : (rtMode === 'on' ? 'off' : 'auto');
            refreshGFXControls();
        });
    }
    if (blurBtn) {
        blurBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            motionBlurOn = !motionBlurOn;
            refreshGFXControls();
        });
    }
    if (lutBtn) {
        lutBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            activeLutIdx = (activeLutIdx + 1) % GFX.LUT_PRESETS.length;
            refreshGFXControls();
        });
    }

    // -------------------------------------------------------------------------
    // Lighting
    // -------------------------------------------------------------------------
    const hemiLight = new THREE.HemisphereLight(0x4a60c8, 0x16052a, 0.72);
    scene.add(hemiLight);

    const sunLight = new THREE.DirectionalLight(0xff92bc, 1.05);
    sunLight.position.set(0, 14, -36);
    scene.add(sunLight);

    const keyRimLight = new THREE.DirectionalLight(0x00d8ff, 0.85);
    keyRimLight.position.set(-11, 10, 12);
    scene.add(keyRimLight);

    const playerLight = new THREE.PointLight(0x00f0ff, 2.2, 16, 1.8);
    playerLight.position.set(0, 2.2, 1.4);
    scene.add(playerLight);

    const roadPulseLight = new THREE.PointLight(0xff007f, 1.6, 24, 1.6);
    roadPulseLight.position.set(0, 3.2, -16);
    scene.add(roadPulseLight);

    // -------------------------------------------------------------------------
    // Procedural PBR Textures
    // -------------------------------------------------------------------------
    const roadTex = GFX.createRoadPBRTextures(gpuInfo.maxAniso);
    const armorTex = GFX.createArmorPBRTextures(gpuInfo.maxAniso);
    const hazardTex = GFX.createHazardTexture(gpuInfo.maxAniso);
    const buildingTex = GFX.createBuildingPBRTextures(gpuInfo.maxAniso);

    // -------------------------------------------------------------------------
    // Sky Dome (Atmospheric Scattering) & GPU Particles
    // -------------------------------------------------------------------------
    const sky = GFX.createAtmosphereSkyDome();
    scene.add(sky.mesh);

    const rainSys = GFX.createGPURainSystem(gpuInfo.tier === 'low' ? 750 : 1400);
    scene.add(rainSys.points);

    const streakSys = GFX.createGPUSpeedStreaks(gpuInfo.tier === 'low' ? 90 : 165);
    scene.add(streakSys.lines);

    const burstPool = GFX.createGPUBurstPool(420);
    scene.add(burstPool.points);

    // -------------------------------------------------------------------------
    // Shared Materials & Geometries for Procedural 3D World
    // -------------------------------------------------------------------------
    const roadMat = new THREE.MeshStandardMaterial({
        map: roadTex.map,
        roughnessMap: roadTex.roughnessMap,
        normalMap: roadTex.normalMap,
        normalScale: new THREE.Vector2(0.85, 0.85),
        emissive: new THREE.Color(0xffffff),
        emissiveMap: roadTex.emissiveMap,
        emissiveIntensity: 0.95,
        metalness: 0.35,
        roughness: 0.90, // multiplied by roughnessMap (puddles -> ~0.05)
        envMapIntensity: 0.72,
    });

    const railBodyMat = new THREE.MeshStandardMaterial({
        color: 0x161c34,
        map: armorTex.map,
        roughnessMap: armorTex.roughnessMap,
        normalMap: armorTex.normalMap,
        metalness: 0.72,
        roughness: 0.42,
    });

    const cyanNeonMat = new THREE.MeshBasicMaterial({ color: 0x00f0ff });
    const pinkNeonMat = new THREE.MeshBasicMaterial({ color: 0xff007f });
    const yellowNeonMat = new THREE.MeshBasicMaterial({ color: 0xffe600 });
    const greenNeonMat = new THREE.MeshBasicMaterial({ color: 0x00ff88 });
    const whiteNeonMat = new THREE.MeshBasicMaterial({ color: 0xeaffff });

    const gantryBodyMat = new THREE.MeshStandardMaterial({
        color: 0x181f38,
        map: armorTex.map,
        roughnessMap: armorTex.roughnessMap,
        normalMap: armorTex.normalMap,
        metalness: 0.78,
        roughness: 0.36,
    });

    const buildingMat = new THREE.MeshStandardMaterial({
        map: buildingTex.map,
        roughnessMap: buildingTex.roughnessMap,
        emissive: new THREE.Color(0xffffff),
        emissiveMap: buildingTex.emissiveMap,
        emissiveIntensity: 0.78,
        metalness: 0.65,
        roughness: 0.68,
        envMapIntensity: 0.85,
    });

    const canyonMat = new THREE.MeshStandardMaterial({
        color: 0x08071a,
        roughness: 0.9,
        metalness: 0.25,
    });

    // Main highway deck
    const roadLen = 92;
    const roadMesh = new THREE.Mesh(new THREE.PlaneGeometry(ROAD_W, roadLen), roadMat);
    roadMesh.rotation.x = -Math.PI / 2;
    roadMesh.position.set(0, 0, -34);
    scene.add(roadMesh);

    // Lower cyber-canyon grid deck so city feels grounded
    const canyonMesh = new THREE.Mesh(new THREE.PlaneGeometry(160, 170), canyonMat);
    canyonMesh.rotation.x = -Math.PI / 2;
    canyonMesh.position.set(0, -1.6, -55);
    scene.add(canyonMesh);

    // Beveled side guardrails + glowing strips
    const railNeonStrips = [];
    for (const side of [-1, 1]) {
        const railGroup = new THREE.Group();
        const beam = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.55, roadLen), railBodyMat);
        beam.position.set(side * (ROAD_W * 0.5 + 0.28), 0.14, -34);
        railGroup.add(beam);

        const strip = new THREE.Mesh(
            new THREE.BoxGeometry(0.11, 0.13, roadLen),
            (side === -1 ? cyanNeonMat : pinkNeonMat).clone()
        );
        strip.position.set(side * (ROAD_W * 0.5 + 0.04), 0.44, -34);
        railNeonStrips.push(strip.material);
        railGroup.add(strip);

        const curbGlow = new THREE.Mesh(
            new THREE.BoxGeometry(0.08, 0.05, roadLen),
            cyanNeonMat.clone()
        );
        curbGlow.position.set(side * (ROAD_W * 0.5 + 0.58), 0.06, -34);
        railNeonStrips.push(curbGlow.material);
        railGroup.add(curbGlow);

        // Under-skirt deck apron
        const skirt = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.8, roadLen), railBodyMat);
        skirt.position.set(side * (ROAD_W * 0.5 + 0.55), -0.95, -34);
        railGroup.add(skirt);

        scene.add(railGroup);
    }

    // Procedural hexagonal neon gantry arches
    const GANTRY_COUNT = 6;
    const GANTRY_SPACING = 14.5;
    const gantries = [];
    const gantryNeonMats = [];

    function buildGantryArch(idx) {
        const g = new THREE.Group();
        const spanHalf = ROAD_W * 0.5 + 0.65;
        const pillarH = 6.2;

        // Angled side pillars
        const pillarGeo = new THREE.BoxGeometry(0.48, pillarH, 0.55);
        for (const side of [-1, 1]) {
            const p = new THREE.Mesh(pillarGeo, gantryBodyMat);
            p.position.set(side * spanHalf, pillarH * 0.5 - 0.15, 0);
            p.rotation.z = side * 0.12;
            g.add(p);

            // Base anchor block
            const foot = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.85, 0.95), gantryBodyMat);
            foot.position.set(side * (spanHalf + 0.35), 0.25, 0);
            g.add(foot);
        }

        // Top truss crossbeam
        const topBeam = new THREE.Mesh(new THREE.BoxGeometry(spanHalf * 2 - 0.4, 0.55, 0.65), gantryBodyMat);
        topBeam.position.set(0, pillarH - 0.05, 0);
        g.add(topBeam);

        // Chamfered inner glowing neon tube frame
        const innerMat = (idx % 2 === 0 ? cyanNeonMat : pinkNeonMat).clone();
        gantryNeonMats.push(innerMat);
        const topStrip = new THREE.Mesh(new THREE.BoxGeometry(spanHalf * 2 - 1.2, 0.14, 0.18), innerMat);
        topStrip.position.set(0, pillarH - 0.36, 0.24);
        g.add(topStrip);

        for (const side of [-1, 1]) {
            const sideStrip = new THREE.Mesh(new THREE.BoxGeometry(0.14, pillarH - 0.8, 0.18), innerMat);
            sideStrip.position.set(side * (spanHalf - 0.38), pillarH * 0.48, 0.24);
            sideStrip.rotation.z = side * 0.12;
            g.add(sideStrip);

            // Overhead diagonal light chevron (flush inside top arch corner)
            const diag = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.12, 0.14), innerMat);
            diag.position.set(side * (spanHalf - 1.15), pillarH - 0.72, 0.24);
            diag.rotation.z = side * 0.56;
            g.add(diag);
        }

        g.position.z = -idx * GANTRY_SPACING - 8;
        return g;
    }

    for (let i = 0; i < GANTRY_COUNT; i++) {
        const arch = buildGantryArch(i);
        gantries.push(arch);
        scene.add(arch);
    }

    // Procedural flanking skyscrapers + beacons + floating skyline rings
    const BUILDINGS_PER_SIDE = 16;
    const BUILDING_SPAN = 112;
    const buildings = [];
    const beaconMats = [];

    function createSkyscraper(side, idx) {
        const g = new THREE.Group();
        const depthRow = idx % 2; // 0 = near corridor, 1 = tall rear skyline
        const w = 3.6 + Math.random() * 4.4;
        const d = 4.2 + Math.random() * 5.2;
        const h = depthRow === 0 ? 11 + Math.random() * 20 : 22 + Math.random() * 34;

        const tower = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), buildingMat);
        tower.position.y = h * 0.5 - 1.6;
        g.add(tower);

        // Setback crown block
        const cw = w * (0.52 + Math.random() * 0.25);
        const cd = d * (0.52 + Math.random() * 0.25);
        const ch = 2.6 + Math.random() * 6.5;
        const crown = new THREE.Mesh(new THREE.BoxGeometry(cw, ch, cd), gantryBodyMat);
        crown.position.y = h - 1.6 + ch * 0.5;
        g.add(crown);

        // Rooftop neon trim halo
        const trimCol = idx % 3 === 0 ? cyanNeonMat : (idx % 3 === 1 ? pinkNeonMat : yellowNeonMat);
        const trim = new THREE.Mesh(new THREE.BoxGeometry(cw + 0.16, 0.22, cd + 0.16), trimCol);
        trim.position.y = h - 1.6 + ch - 0.18;
        g.add(trim);

        // Spire + blinking beacon
        if (Math.random() > 0.35) {
            const sh = 3.5 + Math.random() * 8;
            const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.14, sh, 6), gantryBodyMat);
            spire.position.y = h - 1.6 + ch + sh * 0.5;
            g.add(spire);
            const bm = new THREE.MeshBasicMaterial({ color: idx % 2 === 0 ? 0xff007f : 0x00f0ff });
            beaconMats.push(bm);
            const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 6), bm);
            beacon.position.y = h - 1.6 + ch + sh;
            g.add(beacon);
        }

        // Occasional street-facing holographic vertical sign on front row
        if (depthRow === 0 && Math.random() > 0.45) {
            const signCol = Math.random() > 0.5 ? pinkNeonMat : cyanNeonMat;
            const sign = new THREE.Mesh(new THREE.BoxGeometry(0.18, 4.2 + Math.random() * 3.5, 1.3), signCol);
            sign.position.set(-side * (w * 0.5 + 0.35), 4.5 + Math.random() * 5.0, 0);
            g.add(sign);
        }

        const xOff = depthRow === 0 ? (9.8 + Math.random() * 3.5) : (18.5 + Math.random() * 14.0);
        g.position.set(side * xOff, 0, -((idx / BUILDINGS_PER_SIDE) * BUILDING_SPAN) + 12);
        return g;
    }

    for (const side of [-1, 1]) {
        for (let i = 0; i < BUILDINGS_PER_SIDE; i++) {
            const b = createSkyscraper(side, i);
            buildings.push(b);
            scene.add(b);
        }
    }

    // -------------------------------------------------------------------------
    // Articulated Procedural Cyber-Runner Player Mesh
    // -------------------------------------------------------------------------
    function buildPlayer() {
        const root = new THREE.Group();
        const bodyPivot = new THREE.Group();
        root.add(bodyPivot);

        const armorMat = new THREE.MeshStandardMaterial({
            color: 0x162238,
            map: armorTex.map,
            roughnessMap: armorTex.roughnessMap,
            normalMap: armorTex.normalMap,
            metalness: 0.78,
            roughness: 0.28,
            envMapIntensity: 1.5,
        });
        const trimMat = new THREE.MeshBasicMaterial({ color: 0x00f0ff });
        const coreMat = new THREE.MeshBasicMaterial({ color: 0xff007f });
        const flameMat = new THREE.MeshBasicMaterial({
            color: 0xff007f,
            transparent: true,
            opacity: 0.88,
        });

        // Torso
        const torso = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.92, 0.52), armorMat);
        torso.position.y = 1.24;
        bodyPivot.add(torso);

        // Shoulder pauldrons
        for (const s of [-1, 1]) {
            const sh = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.28, 0.58), armorMat);
            sh.position.set(s * 0.52, 1.58, 0);
            sh.rotation.z = -s * 0.22;
            bodyPivot.add(sh);

            const st = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.06, 0.60), trimMat);
            st.position.set(s * 0.52, 1.66, 0);
            st.rotation.z = -s * 0.22;
            bodyPivot.add(st);
        }

        // Chest & back glowing energy cores (runner faces -Z down the track; +Z faces camera!)
        const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.16, 0), coreMat);
        core.scale.set(1, 1.35, 0.5);
        core.position.set(0, 1.28, -0.29);
        bodyPivot.add(core);

        const backCore = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.48, 0.22), armorMat);
        backCore.position.set(0, 1.28, 0.34);
        bodyPivot.add(backCore);

        const packStrip = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.08, 0.08), trimMat);
        packStrip.position.set(0, 1.44, 0.46);
        bodyPivot.add(packStrip);

        const spineGem = new THREE.Mesh(new THREE.OctahedronGeometry(0.14, 0), coreMat);
        spineGem.scale.set(0.85, 1.4, 0.55);
        spineGem.position.set(0, 1.24, 0.46);
        bodyPivot.add(spineGem);

        // Twin thruster cones angled behind runner (+Z toward camera)
        const thrusters = [];
        for (const s of [-1, 1]) {
            const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 0.22, 8), armorMat);
            nozzle.position.set(s * 0.16, 1.04, 0.36);
            nozzle.rotation.x = -0.35;
            bodyPivot.add(nozzle);

            const flame = new THREE.Mesh(new THREE.ConeGeometry(0.10, 0.56, 8), flameMat);
            flame.position.set(s * 0.16, 0.72, 0.48);
            flame.rotation.x = Math.PI - 0.38;
            bodyPivot.add(flame);
            thrusters.push(flame);
        }

        // Cyber helmet + glowing visor (front faces -Z down highway, rear LED bar faces +Z camera)
        const headGroup = new THREE.Group();
        headGroup.position.set(0, 1.98, 0);
        const helm = new THREE.Mesh(new THREE.BoxGeometry(0.60, 0.54, 0.62), armorMat);
        headGroup.add(helm);
        const crest = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.14, 0.72), trimMat);
        crest.position.set(0, 0.28, 0.04);
        headGroup.add(crest);
        const visorFront = new THREE.Mesh(new THREE.BoxGeometry(0.50, 0.14, 0.10), trimMat);
        visorFront.position.set(0, 0.04, -0.30);
        headGroup.add(visorFront);
        const visorRear = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.11, 0.09), trimMat);
        visorRear.position.set(0, 0.05, 0.31);
        headGroup.add(visorRear);
        bodyPivot.add(headGroup);

        // Articulated arms & legs
        function makeLimb(w, h, d, colorMat) {
            const pivot = new THREE.Group();
            const upper = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), armorMat);
            upper.position.y = -h * 0.5;
            pivot.add(upper);
            const band = new THREE.Mesh(new THREE.BoxGeometry(w + 0.03, 0.08, d + 0.03), colorMat);
            band.position.y = -h * 0.78;
            pivot.add(band);
            return pivot;
        }

        const armL = makeLimb(0.22, 0.70, 0.22, trimMat);
        armL.position.set(-0.56, 1.48, 0);
        const armR = makeLimb(0.22, 0.70, 0.22, trimMat);
        armR.position.set(0.56, 1.48, 0);
        bodyPivot.add(armL, armR);

        const legL = makeLimb(0.28, 0.78, 0.30, coreMat);
        legL.position.set(-0.22, 0.80, 0);
        const legR = makeLimb(0.28, 0.78, 0.30, coreMat);
        legR.position.set(0.22, 0.80, 0);
        bodyPivot.add(legL, legR);

        // Fresnel-style Shield Dome
        const shieldMat = new THREE.ShaderMaterial({
            transparent: true,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
            uniforms: { uTime: { value: 0 }, uColor: { value: new THREE.Color(0x00ff88) } },
            vertexShader: `
                varying vec3 vNorm;
                varying vec3 vView;
                void main() {
                    vec4 mv = modelViewMatrix * vec4(position, 1.0);
                    vNorm = normalize(normalMatrix * normal);
                    vView = normalize(-mv.xyz);
                    gl_Position = projectionMatrix * mv;
                }
            `,
            fragmentShader: `
                varying vec3 vNorm;
                varying vec3 vView;
                uniform float uTime;
                uniform vec3 uColor;
                void main() {
                    float rim = pow(1.0 - abs(dot(vNorm, vView)), 2.2);
                    float pulse = 0.72 + 0.28 * sin(uTime * 8.0);
                    gl_FragColor = vec4(uColor * 1.4, (rim * 0.85 + 0.08) * pulse);
                }
            `,
        });
        const shieldMesh = new THREE.Mesh(new THREE.SphereGeometry(1.38, 20, 16), shieldMat);
        shieldMesh.position.y = 1.15;
        shieldMesh.visible = false;
        root.add(shieldMesh);

        // Ground Aura Ring (visible during Fever or Shield)
        const auraRing = new THREE.Mesh(
            new THREE.RingGeometry(0.72, 1.05, 32),
            new THREE.MeshBasicMaterial({ color: 0x00f0ff, side: THREE.DoubleSide, transparent: true, opacity: 0.72 })
        );
        auraRing.rotation.x = -Math.PI / 2;
        auraRing.position.y = 0.05;
        root.add(auraRing);

        return { root, bodyPivot, armL, armR, legL, legR, thrusters, shieldMesh, shieldMat, auraRing, trimMat, coreMat, flameMat };
    }

    const player = buildPlayer();
    scene.add(player.root);

    // -------------------------------------------------------------------------
    // Procedural Obstacle & Pickup Mesh Builders
    // -------------------------------------------------------------------------
    const hazardMat = new THREE.MeshStandardMaterial({
        map: hazardTex,
        emissive: new THREE.Color(0xff007f),
        emissiveMap: hazardTex,
        emissiveIntensity: 0.55,
        metalness: 0.45,
        roughness: 0.35,
    });
    const fullBodyMat = new THREE.MeshStandardMaterial({
        color: 0x240b2c,
        map: armorTex.map,
        roughnessMap: armorTex.roughnessMap,
        normalMap: armorTex.normalMap,
        metalness: 0.72,
        roughness: 0.32,
    });
    const droneBodyMat = new THREE.MeshStandardMaterial({
        color: 0x0b2546,
        map: armorTex.map,
        roughnessMap: armorTex.roughnessMap,
        normalMap: armorTex.normalMap,
        metalness: 0.85,
        roughness: 0.25,
    });
    const rampMat = new THREE.MeshStandardMaterial({
        color: 0x00ff88,
        emissive: new THREE.Color(0x00cc66),
        emissiveIntensity: 0.55,
        metalness: 0.35,
        roughness: 0.3,
        transparent: true,
        opacity: 0.88,
    });

    // Extruded ramp wedge geometry
    const rampShape = new THREE.Shape();
    rampShape.moveTo(0, 0);
    rampShape.lineTo(2.4, 0);
    rampShape.lineTo(2.4, 0.95);
    rampShape.closePath();
    const rampGeo = new THREE.ExtrudeGeometry(rampShape, { depth: 1.95, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.05, bevelSegments: 2 });
    rampGeo.center();

    function buildObstacleMesh(type) {
        const g = new THREE.Group();
        if (type === 'low') {
            // Armored stanchions + hazard cross-barrier + dual neon laser bars
            for (const s of [-1, 1]) {
                const post = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.32, 0.34), gantryBodyMat);
                post.position.set(s * 0.95, 0.66, 0);
                g.add(post);
                const cap = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.14, 0.38), pinkNeonMat);
                cap.position.set(s * 0.95, 1.32, 0);
                g.add(cap);
            }
            const plate = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.44, 0.16), hazardMat);
            plate.position.set(0, 0.42, 0);
            g.add(plate);
            const laser1 = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 1.88, 8), yellowNeonMat);
            laser1.rotation.z = Math.PI / 2;
            laser1.position.set(0, 0.92, 0);
            g.add(laser1);
            const laser2 = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.88, 8), pinkNeonMat);
            laser2.rotation.z = Math.PI / 2;
            laser2.position.set(0, 1.18, 0);
            g.add(laser2);
        } else if (type === 'high') {
            // Grounded laser guide posts + hovering twin-rotor drone gantry
            const guideMat = new THREE.MeshBasicMaterial({ color: 0x00f0ff, transparent: true, opacity: 0.36 });
            for (const s of [-1, 1]) {
                const pole = new THREE.Mesh(new THREE.BoxGeometry(0.11, 2.7, 0.11), guideMat);
                pole.position.set(s * 1.02, 1.35, 0);
                g.add(pole);
                const base = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.14, 0.32), cyanNeonMat);
                base.position.set(s * 1.02, 0.07, 0);
                g.add(base);
            }
            const hull = new THREE.Mesh(new THREE.BoxGeometry(1.96, 1.05, 0.65), droneBodyMat);
            hull.position.set(0, 2.08, 0);
            g.add(hull);
            const frame = new THREE.Mesh(new THREE.BoxGeometry(2.08, 0.12, 0.72), cyanNeonMat);
            frame.position.set(0, 1.54, 0);
            g.add(frame);
            const topFrame = new THREE.Mesh(new THREE.BoxGeometry(2.08, 0.10, 0.72), cyanNeonMat);
            topFrame.position.set(0, 2.62, 0);
            g.add(topFrame);

            const rotors = [];
            for (const s of [-1, 1]) {
                const eye = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 10), pinkNeonMat);
                eye.position.set(s * 0.48, 2.06, 0.33);
                g.add(eye);
                const rotor = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.04, 0.11), cyanNeonMat);
                rotor.position.set(s * 0.85, 2.75, 0);
                g.add(rotor);
                rotors.push(rotor);
            }
            const scanCone = new THREE.Mesh(
                new THREE.ConeGeometry(0.88, 1.48, 12, 1, true),
                new THREE.MeshBasicMaterial({ color: 0x00f0ff, transparent: true, opacity: 0.14, side: THREE.DoubleSide, depthWrite: false })
            );
            scanCone.position.set(0, 0.78, 0);
            g.add(scanCone);
            g.userData.rotors = rotors;
        } else if (type === 'full') {
            // Heavy chamfered blast monolith with glowing X warning braces
            const monolith = new THREE.Mesh(new THREE.BoxGeometry(1.92, 3.05, 0.85), fullBodyMat);
            monolith.position.y = 1.52;
            g.add(monolith);
            const base = new THREE.Mesh(new THREE.BoxGeometry(2.04, 0.48, 0.94), hazardMat);
            base.position.y = 0.24;
            g.add(base);
            const cap = new THREE.Mesh(new THREE.BoxGeometry(2.02, 0.18, 0.92), pinkNeonMat);
            cap.position.y = 3.08;
            g.add(cap);
            for (const side of [-1, 1]) {
                const edge = new THREE.Mesh(new THREE.BoxGeometry(0.10, 3.08, 0.92), pinkNeonMat);
                edge.position.set(side * 0.96, 1.54, 0);
                g.add(edge);
            }
            for (const dir of [-1, 1]) {
                const xBar = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.18, 0.08), yellowNeonMat);
                xBar.position.set(0, 1.65, 0.45);
                xBar.rotation.z = dir * 0.72;
                g.add(xBar);
            }
        } else if (type === 'ramp') {
            const wedge = new THREE.Mesh(rampGeo, rampMat);
            wedge.rotation.y = Math.PI / 2;
            wedge.position.set(0, 0.48, 0);
            g.add(wedge);
            for (let i = 0; i < 3; i++) {
                const bar = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.06, 0.14), whiteNeonMat);
                bar.position.set(0, 0.22 + i * 0.30, 0.75 - i * 0.72);
                bar.rotation.x = -0.38;
                g.add(bar);
            }
        }
        return g;
    }

    const crystalGeo = new THREE.OctahedronGeometry(0.36, 0);
    const crystalInnerGeo = new THREE.OctahedronGeometry(0.19, 0);
    const orbitRingGeo = new THREE.TorusGeometry(0.46, 0.025, 6, 20);
    const crystalMat = new THREE.MeshStandardMaterial({
        color: 0x00f0ff,
        emissive: new THREE.Color(0x00c8ff),
        emissiveIntensity: 0.72,
        metalness: 0.3,
        roughness: 0.12,
        transparent: true,
        opacity: 0.92,
    });

    function buildPickupMesh(kind) {
        const g = new THREE.Group();
        if (kind === 'banana') {
            const gem = new THREE.Mesh(crystalGeo, crystalMat);
            gem.scale.set(0.85, 1.35, 0.85);
            g.add(gem);
            const inner = new THREE.Mesh(crystalInnerGeo, whiteNeonMat);
            inner.scale.set(0.75, 1.25, 0.75);
            g.add(inner);
            const ring = new THREE.Mesh(orbitRingGeo, cyanNeonMat);
            ring.rotation.x = 0.7;
            g.add(ring);
            g.userData.ring = ring;
        } else if (kind === 'magnet') {
            const arc = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.12, 10, 20, Math.PI), cyanNeonMat);
            g.add(arc);
            for (const s of [-1, 1]) {
                const pole = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.24, 0.22), pinkNeonMat);
                pole.position.set(s * 0.42, -0.10, 0);
                g.add(pole);
            }
        } else if (kind === 'shield') {
            const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.36, 0), greenNeonMat);
            g.add(core);
            const cage = new THREE.Mesh(
                new THREE.IcosahedronGeometry(0.54, 1),
                new THREE.MeshBasicMaterial({ color: 0x00ff88, wireframe: true, transparent: true, opacity: 0.8 })
            );
            g.add(cage);
            g.userData.cage = cage;
        } else if (kind === 'mult') {
            const r1 = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.08, 8, 24), pinkNeonMat);
            const r2 = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.07, 8, 24), yellowNeonMat);
            r2.rotation.y = Math.PI / 2;
            g.add(r1, r2);
        }
        return g;
    }

    const obstacleMeshes = new Map();
    const pickupMeshes = new Map();

    function clearWorldMeshes() {
        for (const m of obstacleMeshes.values()) scene.remove(m);
        for (const m of pickupMeshes.values()) scene.remove(m);
        obstacleMeshes.clear();
        pickupMeshes.clear();
    }

    // -------------------------------------------------------------------------
    // Game State (100% verbatim Neon Rush rules, scoring, and physics!)
    // -------------------------------------------------------------------------
    let state = 'menu'; // menu | playing | dead
    let score = 0;
    let distanceScore = 0;
    let bananas = 0;
    let bestScore = Number(localStorage.getItem('argan_neon_rush_best') || 0);
    if (!localStorage.getItem('argan_neon_rush_div30_done')) {
        if (bestScore > 0) {
            bestScore = Math.max(1, Math.round(bestScore / 30));
            localStorage.setItem('argan_neon_rush_best', String(bestScore));
        }
        localStorage.setItem('argan_neon_rush_div30_done', '1');
    }
    bestUI.textContent = bestScore;

    let speed = 0.0086;
    let trackScroll = 0;
    let totalScroll = 0;
    let runCycle = 0;
    let shakeSteps = 0;
    let fever = 0;
    let feverSteps = 0;
    let magnetSteps = 0;
    let shieldActive = false;
    let multSteps = 0;
    let invulnSteps = 0;

    let targetLane = 1;
    let laneX = 1.0;
    let prevLaneX = 1.0;
    let playerY = 0;
    let playerVy = 0;
    let onGround = true;
    let slideSteps = 0;
    let jumpBufferSteps = 0;
    let coyoteSteps = 0;

    let obstacles = [];
    let pickups = [];
    let floatingTexts = [];
    let nextWaveDist = 0.36;
    let prevSafeLanes = [0, 1, 2];

    let rafId = null;
    let lastFrameTime = 0;
    let accumulator = 0;
    let animTime = 0;

    function spawnWorldBurst(wx, wy, wz, colorHex, count = 12, spread = 4.0) {
        burstPool.spawn(wx, wy, wz, colorHex, count, spread, state === 'playing' ? 4.5 : 0);
    }

    function addFloatingTextWorld(wx, wy, wz, text, color) {
        floatingTexts.push({ wx, wy, wz, text, color, life: 42, rise: 0 });
    }

    // Generátor vln zaručující 100% průchodnost
    function spawnWave() {
        const zStart = 1.06;
        const obstacleProb = Math.min(0.92, 0.58 + (speed - 0.0074) * 28);
        const lanes = [0, 1, 2];

        const reachableOpen = lanes.filter(l => prevSafeLanes.some(prev => Math.abs(prev - l) <= 1));
        const candidateOpen = reachableOpen.length > 0 ? reachableOpen : lanes;
        const guaranteedOpen = candidateOpen[Math.floor(Math.random() * candidateOpen.length)];

        const types = ['low', 'high', 'full'];
        const spawnedObstacles = [];
        const safeLanesNow = [];

        for (let l = 0; l < 3; l++) {
            if (l === guaranteedOpen) {
                safeLanesNow.push(l);
                continue;
            }
            if (Math.random() < obstacleProb) {
                let type;
                if (speed < 0.0085) {
                    type = Math.random() < 0.45 ? 'low' : (Math.random() < 0.5 ? 'high' : 'full');
                } else {
                    type = types[Math.floor(Math.random() * types.length)];
                }
                const rampRoll = (type === 'low' && Math.random() < 0.16);
                spawnedObstacles.push({
                    lane: l,
                    z: zStart,
                    type: rampRoll ? 'ramp' : type,
                    passed: false,
                    smashed: false
                });
                if (rampRoll) safeLanesNow.push(l);
            } else {
                safeLanesNow.push(l);
            }
        }

        if (safeLanesNow.length === 0) {
            safeLanesNow.push(guaranteedOpen);
        }

        for (const ob of spawnedObstacles) {
            obstacles.push(ob);
        }
        prevSafeLanes = safeLanesNow;

        const bananaLane = safeLanesNow[Math.floor(Math.random() * safeLanesNow.length)];
        const hasRampInLane = spawnedObstacles.some(o => o.lane === bananaLane && o.type === 'ramp');
        const arcCount = 4 + Math.floor(Math.random() * 3);
        for (let i = 0; i < arcCount; i++) {
            const bz = zStart - 0.02 + i * 0.045;
            const arcY = hasRampInLane ? 0.55 + Math.sin((i / Math.max(1, arcCount - 1)) * Math.PI) * 1.15 : 0.18;
            pickups.push({
                lane: bananaLane,
                z: bz,
                y: arcY,
                kind: 'banana',
                collected: false
            });
        }

        if (Math.random() < 0.17) {
            const pLane = safeLanesNow[Math.floor(Math.random() * safeLanesNow.length)];
            const kinds = ['magnet', 'shield', 'mult'];
            const kind = kinds[Math.floor(Math.random() * kinds.length)];
            pickups.push({
                lane: pLane,
                z: zStart + 0.06,
                y: 0.24,
                kind,
                collected: false
            });
        }

        nextWaveDist = Math.max(0.28, speed * 36 + Math.random() * 0.12);
    }

    function moveLane(dir) {
        if (state !== 'playing') return;
        const next = Math.max(0, Math.min(2, targetLane + dir));
        if (next !== targetLane) {
            targetLane = next;
            sfx(420, 'triangle', 0.07, 0.09, 540);
        }
    }

    function requestJump() {
        if (state !== 'playing') return;
        jumpBufferSteps = 8;
    }

    function requestSlide() {
        if (state !== 'playing') return;
        if (!onGround && playerY > 0.05) {
            playerVy = Math.min(playerVy, -0.18);
            slideSteps = 34;
            sfx(260, 'sawtooth', 0.09, 0.08, 130);
        } else if (slideSteps < 20) {
            slideSteps = 36;
            sfx(290, 'sawtooth', 0.1, 0.08, 150);
        }
    }

    function performJump(vyVal = 0.225) {
        playerVy = vyVal;
        onGround = false;
        coyoteSteps = 0;
        jumpBufferSteps = 0;
        slideSteps = 0;
        spawnWorldBurst(toWorldX(laneX), 0.18, 0, 0x00f0ff, 12, 3.2);
        sfx(320, 'sine', 0.13, 0.13, 620);
    }

    function startGame() {
        ensureAudio();
        clearWorldMeshes();
        state = 'playing';
        overlay.classList.add('hidden');
        score = 0;
        distanceScore = 0;
        bananas = 0;
        speed = 0.0074;
        trackScroll = 0;
        runCycle = 0;
        shakeSteps = 0;
        fever = 0;
        feverSteps = 0;
        magnetSteps = 0;
        shieldActive = false;
        multSteps = 0;
        invulnSteps = 0;

        targetLane = 1;
        laneX = 1.0;
        prevLaneX = 1.0;
        playerY = 0;
        playerVy = 0;
        onGround = true;
        slideSteps = 0;
        jumpBufferSteps = 0;
        coyoteSteps = 0;

        obstacles = [];
        pickups = [];
        floatingTexts = [];
        prevSafeLanes = [0, 1, 2];
        nextWaveDist = 0.22;

        lastFrameTime = 0;
        accumulator = 0;
        updateHUD();
        if (window.ArganSoundtrack) {
            window.ArganSoundtrack.setDucking(false);
            window.ArganSoundtrack.setTempoMultiplier(1.0);
        }
    }
    window.startGame = startGame;

    function gameOver() {
        state = 'dead';
        const total = Math.floor(score);
        if (total > bestScore) {
            bestScore = total;
            localStorage.setItem('argan_neon_rush_best', String(bestScore));
        }
        updateHUD();
        sfx(140, 'sawtooth', 0.35, 0.22, 48);
        if (window.ArganSoundtrack) {
            window.ArganSoundtrack.setDucking(true);
            window.ArganSoundtrack.setTempoMultiplier(1.0);
        }

        ovTitle.textContent = 'KONEC JÍZDY';
        ovDesc.innerHTML = `Skóre: <strong style="color:#00f0ff">${total}</strong> | 💎 Krystaly: <strong style="color:#00f0ff">${bananas}</strong> | Rekord: <strong style="color:#00ff88">${bestScore}</strong>`;
        ovBtn.textContent = 'HRÁT ZNOVU';

        const scoreBox = document.getElementById('rush-auth-score-box');
        if (scoreBox && window.ArganScoreAuth) {
            scoreBox.style.display = 'block';
            window.ArganScoreAuth.renderScoreBox(scoreBox, {
                gameName: GAME_NAME,
                getScore: () => total,
                onSaved: () => fetchTopScores()
            });
        }
        fetchTopScores();
        overlay.classList.remove('hidden');
    }

    let rushTitleUnlocked = false;
    function updateHUD() {
        const total = Math.floor(score);
        const rushLvl = Math.min(100, Math.floor(total / 35) + 1);
        const lvlEl = document.getElementById('rush-lvl-ui');
        if (lvlEl) lvlEl.textContent = `${rushLvl}/100`;
        if (rushLvl >= 100 && !rushTitleUnlocked) {
            rushTitleUnlocked = true;
            if (window.ArganScoreAuth) window.ArganScoreAuth.unlockTitle('Neon Rush', 'beat_100');
        }
        scoreUI.textContent = total;
        bananasUI.textContent = bananas;
        bestUI.textContent = Math.max(bestScore, total);
        feverFill.style.width = `${feverSteps > 0 ? (feverSteps / 360) * 100 : Math.min(100, fever)}%`;

        const active = [];
        if (feverSteps > 0) active.push(`⚡ FEVER ${Math.ceil(feverSteps / 60)}s`);
        if (shieldActive) active.push('🛡️ ŠTÍT');
        if (magnetSteps > 0) active.push(`🧲 ${Math.ceil(magnetSteps / 60)}s`);
        if (multSteps > 0) active.push(`✨ 2× (${Math.ceil(multSteps / 60)}s)`);
        buffsUI.textContent = active.length ? active.join(' | ') : `RYCHLOST ${Math.round((speed / 0.0074) * 100)}%`;
    }

    function stepPhysics() {
        if (state !== 'playing') return;

        const activeSpeed = feverSteps > 0 ? Math.min(0.022, speed * 1.35) : speed;
        trackScroll = (trackScroll + activeSpeed * 12) % 1;
        totalScroll += activeSpeed * 58.0;
        runCycle += 0.25 * (activeSpeed / 0.0074);

        speed = Math.min(0.0195, speed + 0.0000028);
        if (window.ArganSoundtrack) {
            window.ArganSoundtrack.setTempoMultiplier(1.0 + (speed - 0.0074) * 32);
        }

        const curMult = (multSteps > 0 ? 2 : 1) * (feverSteps > 0 ? 2 : 1);
        distanceScore += (activeSpeed * 160 * curMult) / 30;
        score += (activeSpeed * 160 * curMult) / 30;

        prevLaneX = laneX;
        laneX += (targetLane - laneX) * 0.28;
        if (Math.abs(targetLane - laneX) < 0.008) laneX = targetLane;

        if (shakeSteps > 0) shakeSteps--;
        if (slideSteps > 0) {
            slideSteps--;
            if (onGround && slideSteps % 2 === 0) {
                spawnWorldBurst(toWorldX(laneX), 0.14, -0.35, feverSteps > 0 ? 0xffe600 : 0x00f0ff, 2, 2.2);
            }
        }
        if (jumpBufferSteps > 0) jumpBufferSteps--;
        if (magnetSteps > 0) magnetSteps--;
        if (multSteps > 0) multSteps--;
        if (invulnSteps > 0) invulnSteps--;
        if (feverSteps > 0) {
            feverSteps--;
            if (feverSteps === 0) fever = 0;
        }

        if (onGround) {
            coyoteSteps = 6;
        } else if (coyoteSteps > 0) {
            coyoteSteps--;
        }

        if (jumpBufferSteps > 0 && coyoteSteps > 0) {
            performJump(0.225);
        }

        if (!onGround) {
            playerY += playerVy;
            playerVy -= 0.0135;
            if (playerY <= 0) {
                playerY = 0;
                playerVy = 0;
                onGround = true;
                spawnWorldBurst(toWorldX(laneX), 0.08, 0, 0x00f0ff, 8, 2.8);
            }
        }

        nextWaveDist -= activeSpeed;
        if (nextWaveDist <= 0) {
            spawnWave();
        }

        const playerTop = playerY + (slideSteps > 0 ? 0.62 : 1.42);
        const playerBottom = playerY;
        const pwx = toWorldX(laneX);
        const pwy = toWorldY(playerY);

        for (const pk of pickups) {
            if (pk.collected) continue;
            pk.z -= activeSpeed;

            if (magnetSteps > 0 && pk.kind === 'banana' && pk.z < 0.42 && pk.z > -0.02) {
                pk.lane += (laneX - pk.lane) * 0.24;
                pk.y += ((playerY + 0.5) - pk.y) * 0.2;
            }

            if (Math.abs(pk.z - PLAYER_Z) < 0.055 && Math.abs(pk.lane - laneX) < 0.48 && Math.abs(pk.y - (playerY + 0.55)) < 0.95) {
                pk.collected = true;
                const wx = toWorldX(pk.lane), wy = toWorldY(pk.y), wz = toWorldZ(pk.z);
                if (pk.kind === 'banana') {
                    bananas++;
                    const pts = (15 * curMult) / 30;
                    score += pts;
                    fever = Math.min(100, fever + 6.5);
                    if (fever >= 100 && feverSteps <= 0) {
                        feverSteps = 360;
                        shakeSteps = 10;
                        addFloatingTextWorld(pwx, pwy + 2.85, 0, '⚡ TURBO FEVER!', '#00f0ff');
                        spawnWorldBurst(pwx, pwy + 1.2, 0, 0xffe600, 26, 6.2);
                        sfx(880, 'triangle', 0.25, 0.16, 1320);
                    } else {
                        sfx(740, 'sine', 0.06, 0.08, 980);
                    }
                    spawnWorldBurst(wx, wy + 0.3, wz, 0x00f0ff, 10, 3.2);
                } else if (pk.kind === 'magnet') {
                    magnetSteps = 480;
                    score += 50 / 30;
                    addFloatingTextWorld(wx, wy + 1.3, wz, '🧲 MAGNET!', '#00f0ff');
                    spawnWorldBurst(wx, wy + 0.4, wz, 0x00f0ff, 18, 4.4);
                    sfx(620, 'triangle', 0.18, 0.14, 920);
                } else if (pk.kind === 'shield') {
                    shieldActive = true;
                    score += 50 / 30;
                    addFloatingTextWorld(wx, wy + 1.3, wz, '🛡️ ŠTÍT!', '#00ff88');
                    spawnWorldBurst(wx, wy + 0.4, wz, 0x00ff88, 18, 4.4);
                    sfx(520, 'sine', 0.18, 0.15, 780);
                } else if (pk.kind === 'mult') {
                    multSteps = 600;
                    score += 50 / 30;
                    addFloatingTextWorld(wx, wy + 1.3, wz, '✨ 2× SKÓRE!', '#ff007f');
                    spawnWorldBurst(wx, wy + 0.4, wz, 0xff007f, 18, 4.4);
                    sfx(680, 'square', 0.15, 0.1, 1020);
                }
            }
        }
        pickups = pickups.filter(pk => {
            if (pk.collected || pk.z <= -0.1) {
                const m = pickupMeshes.get(pk);
                if (m) { scene.remove(m); pickupMeshes.delete(pk); }
                return false;
            }
            return true;
        });

        for (const ob of obstacles) {
            ob.z -= activeSpeed;
            if (ob.smashed) continue;

            const zDist = Math.abs(ob.z - PLAYER_Z);
            const laneDist = Math.abs(ob.lane - laneX);
            if (zDist < HIT_HALF_Z && laneDist < 0.36) {
                if (ob.type === 'ramp') {
                    if (!ob.passed && playerY <= 0.38) {
                        ob.passed = true;
                        performJump(0.3);
                        score += (65 * curMult) / 30;
                        addFloatingTextWorld(pwx, pwy + 2.6, 0, '🚀 BOOST!', '#00ff88');
                        spawnWorldBurst(pwx, 0.4, 0, 0x00ff88, 18, 5.0);
                    }
                    continue;
                }

                let obBottom = 0, obTop = 2.6;
                if (ob.type === 'low') { obBottom = 0; obTop = 0.85; }
                else if (ob.type === 'high') { obBottom = 0.96; obTop = 2.4; }

                const hitsVertically = (playerBottom < obTop) && (playerTop > obBottom);
                if (hitsVertically) {
                    const ox = toWorldX(ob.lane), oz = toWorldZ(ob.z);
                    if (feverSteps > 0) {
                        ob.smashed = true;
                        score += 40 / 30;
                        shakeSteps = 8;
                        spawnWorldBurst(ox, 1.1, oz, 0x00f0ff, 26, 6.2);
                        addFloatingTextWorld(ox, 2.2, oz, 'SMASH +1!', '#00f0ff');
                        sfx(240, 'square', 0.12, 0.14, 90);
                    } else if (shieldActive) {
                        shieldActive = false;
                        invulnSteps = 45;
                        ob.smashed = true;
                        shakeSteps = 12;
                        spawnWorldBurst(ox, 1.1, oz, 0x00ff88, 28, 6.4);
                        addFloatingTextWorld(ox, 2.2, oz, '🛡️ ŠTÍT PRORAŽEN!', '#00ff88');
                        sfx(300, 'sawtooth', 0.2, 0.16, 100);
                    } else if (invulnSteps <= 0) {
                        spawnWorldBurst(pwx, pwy + 1.0, 0, 0xff007f, 38, 7.2);
                        shakeSteps = 16;
                        gameOver();
                        return;
                    }
                }
            }
        }
        obstacles = obstacles.filter(ob => {
            if (ob.smashed || ob.z <= -0.12) {
                const m = obstacleMeshes.get(ob);
                if (m) { scene.remove(m); obstacleMeshes.delete(ob); }
                return false;
            }
            return true;
        });

        for (const ft of floatingTexts) {
            ft.rise += 0.055;
            ft.life--;
        }
        floatingTexts = floatingTexts.filter(ft => ft.life > 0);

        updateHUD();
    }

    // -------------------------------------------------------------------------
    // Scene Synchronization & Render
    // -------------------------------------------------------------------------
    const tmpVec3 = new THREE.Vector3();

    function syncScene(dtSec) {
        animTime += dtSec;
        const feverFactor = feverSteps > 0 ? 1.0 : 0.0;
        const speedNorm = state === 'playing'
            ? ((feverSteps > 0 ? Math.min(0.022, speed * 1.35) : speed) / 0.0074)
            : 1.05;

        if (state !== 'playing') {
            // Smooth idle showcase highway scroll
            totalScroll += dtSec * (state === 'menu' ? 18.0 : 2.5);
            runCycle += dtSec * (state === 'menu' ? 11.0 : 2.0);
        }

        // Scroll wet highway PBR maps toward camera
        const uvScroll = totalScroll / (roadLen / 14.0);
        roadTex.map.offset.y = uvScroll;
        roadTex.roughnessMap.offset.y = uvScroll;
        roadTex.normalMap.offset.y = uvScroll;
        roadTex.emissiveMap.offset.y = uvScroll;

        // Scroll gantry arches & shift accent color in Fever
        const gWrapLen = GANTRY_COUNT * GANTRY_SPACING;
        for (let i = 0; i < gantries.length; i++) {
            const g = gantries[i];
            const zBase = -i * GANTRY_SPACING - 8;
            const zMod = ((((zBase + totalScroll) % gWrapLen) + gWrapLen) % gWrapLen) - gWrapLen + 14;
            g.position.z = zMod;
            const gm = gantryNeonMats[i];
            if (feverFactor > 0.5) {
                gm.color.setHex(i % 2 === 0 ? 0xffe600 : 0x00f0ff);
            } else {
                gm.color.setHex(i % 2 === 0 ? 0x00f0ff : 0xff007f);
            }
        }

        // Scroll flanking skyscrapers smoothly
        for (const b of buildings) {
            b.position.z += dtSec * (state === 'playing' ? speedNorm * 19.0 : (state === 'menu' ? 12.0 : 1.5));
            if (b.position.z > 18) {
                b.position.z -= BUILDING_SPAN;
            }
        }

        // Blink skyscraper beacons & rail strips
        const pulse = 0.5 + 0.5 * Math.sin(animTime * 4.2);
        for (let i = 0; i < beaconMats.length; i++) {
            beaconMats[i].color.setHex(i % 2 === 0
                ? (pulse > 0.55 ? 0xff007f : 0x440022)
                : (pulse <= 0.55 ? 0x00f0ff : 0x003344));
        }
        railNeonStrips.forEach((m, idx) => {
            if (feverFactor > 0.5) m.color.setHex(0xffe600);
            else m.color.setHex(idx % 2 === 0 ? 0x00f0ff : 0xff007f);
        });

        // Update sky dome & GPU particles
        sky.uniforms.uTime.value = animTime;
        sky.uniforms.uFever.value += (feverFactor - sky.uniforms.uFever.value) * Math.min(1, dtSec * 4.5);

        rainSys.uniforms.uTime.value = animTime;
        rainSys.uniforms.uScrollZ.value = totalScroll;
        rainSys.uniforms.uSpeed.value = speedNorm;
        rainSys.uniforms.uFever.value = sky.uniforms.uFever.value;
        rainSys.uniforms.uPixelRatio.value = pixelRatio;

        streakSys.uniforms.uScrollZ.value = totalScroll;
        streakSys.uniforms.uSpeed.value = speedNorm;
        streakSys.uniforms.uFever.value = sky.uniforms.uFever.value;

        burstPool.uniforms.uTime.value = animTime;
        burstPool.uniforms.uPixelRatio.value = pixelRatio;

        // Player pose & articulated kinematics
        const pwx = toWorldX(laneX);
        const pwy = toWorldY(playerY);
        const sliding = slideSteps > 0;
        const blink = invulnSteps > 0 && Math.floor(invulnSteps / 3) % 2 === 1;
        player.root.visible = !blink;
        player.root.position.set(pwx, pwy, 0);

        const latVel = (laneX - prevLaneX) * 60.0;
        const tilt = -(targetLane - laneX) * 0.34;
        player.bodyPivot.rotation.z = tilt;

        if (sliding) {
            player.bodyPivot.rotation.x = -0.95;
            player.bodyPivot.position.y = -0.32;
            player.bodyPivot.scale.set(1.04, 0.72, 1.0);
        } else {
            player.bodyPivot.rotation.x = !onGround ? (playerVy * 0.9) : 0.14;
            player.bodyPivot.position.y = onGround ? Math.abs(Math.sin(runCycle * 1.4)) * 0.14 : 0;
            player.bodyPivot.scale.set(1, 1, 1);
        }

        const stride = onGround && !sliding ? Math.sin(runCycle * 1.4) * 0.92 : (sliding ? 0.5 : 0.42);
        player.legL.rotation.x = stride;
        player.legR.rotation.x = -stride;
        player.armL.rotation.x = -stride * 0.85;
        player.armR.rotation.x = stride * 0.85;

        const accentHex = feverFactor > 0.5 ? 0xffe600 : 0x00f0ff;
        const coreHex = feverFactor > 0.5 ? 0xffe600 : 0xff007f;
        player.trimMat.color.setHex(accentHex);
        player.coreMat.color.setHex(coreHex);
        player.flameMat.color.setHex(coreHex);
        const flameScale = (0.7 + Math.sin(animTime * 48) * 0.28) * (feverFactor > 0.5 ? 1.55 : 1.0);
        player.thrusters.forEach(t => t.scale.set(1, flameScale, 1));

        player.shieldMesh.visible = shieldActive || feverFactor > 0.5;
        player.shieldMat.uniforms.uTime.value = animTime;
        player.shieldMat.uniforms.uColor.value.setHex(feverFactor > 0.5 ? 0xffe600 : 0x00ff88);

        player.auraRing.visible = state === 'playing' || state === 'menu';
        player.auraRing.material.color.setHex(feverFactor > 0.5 ? 0xffe600 : (shieldActive ? 0x00ff88 : 0x00f0ff));
        player.auraRing.position.y = -pwy + 0.06;
        const auraScale = (feverFactor > 0.5 ? 1.25 : 0.92) + Math.sin(animTime * 7) * 0.08;
        player.auraRing.scale.setScalar(auraScale * Math.max(0.45, 1.0 - playerY * 0.28));

        playerLight.position.set(pwx, pwy + 2.2, 1.1);
        playerLight.color.setHex(accentHex);
        playerLight.intensity = feverFactor > 0.5 ? 4.2 : 2.8;
        roadPulseLight.position.z = -18 + Math.sin(animTime * 1.4) * 12;

        // Sync obstacle & pickup meshes
        for (const ob of obstacles) {
            let m = obstacleMeshes.get(ob);
            if (!m) {
                m = buildObstacleMesh(ob.type);
                obstacleMeshes.set(ob, m);
                scene.add(m);
            }
            m.visible = !ob.smashed && ob.z <= 1.08 && ob.z >= -0.08;
            m.position.set(toWorldX(ob.lane), 0, toWorldZ(ob.z));
            if (ob.type === 'high' && m.userData.rotors) {
                m.userData.rotors.forEach((r, idx) => { r.rotation.y += dtSec * (idx === 0 ? 18 : -18); });
                m.position.y = Math.sin(animTime * 5 + ob.z * 9) * 0.06;
            }
        }

        for (const pk of pickups) {
            let m = pickupMeshes.get(pk);
            if (!m) {
                m = buildPickupMesh(pk.kind);
                pickupMeshes.set(pk, m);
                scene.add(m);
            }
            m.visible = !pk.collected && pk.z <= 1.08 && pk.z >= -0.08;
            const hover = Math.sin(animTime * 4.5 + pk.z * 10) * 0.14;
            m.position.set(toWorldX(pk.lane), toWorldY(pk.y) + 0.35 + hover, toWorldZ(pk.z));
            m.rotation.y = animTime * 2.8 + pk.z * 5.0;
            if (m.userData.ring) m.userData.ring.rotation.z = animTime * 3.8;
            if (m.userData.cage) m.userData.cage.rotation.x = animTime * 2.2;
        }

        // Camera framing & subtle shake
        if (state === 'menu') {
            const camSwayX = Math.sin(animTime * 0.38) * 1.45;
            camera.position.set(camSwayX, 3.55 + Math.sin(animTime * 0.55) * 0.22, 6.9);
            camera.lookAt(camSwayX * 0.45, 1.55, -20);
        } else {
            const shakeX = shakeSteps > 0 ? (Math.random() - 0.5) * shakeSteps * 0.045 : 0;
            const shakeY = shakeSteps > 0 ? (Math.random() - 0.5) * shakeSteps * 0.045 : 0;
            const targetCamX = pwx * 0.48;
            camera.position.x += (targetCamX - camera.position.x) * Math.min(1, dtSec * 8.5);
            const targetCamY = 3.85 + pwy * 0.24;
            camera.position.y += (targetCamY - camera.position.y) * Math.min(1, dtSec * 7.5);
            camera.position.z = 6.9 - feverFactor * 0.35;
            camera.position.x += shakeX;
            camera.position.y += shakeY;
            camera.lookAt(camera.position.x * 0.55, 1.52 + pwy * 0.15, -18.5);
        }

        // Keep dynamic horizon & player feet UVs accurate for RT-Hybrid reflection & SDF AO
        camera.updateMatrixWorld();
        tmpVec3.set(0, 0, -145).project(camera);
        post.uniforms.uHorizonY.value = (tmpVec3.y + 1.0) * 0.5;

        tmpVec3.set(pwx, 0, 0).project(camera);
        post.uniforms.uPlayerUV.value.set((tmpVec3.x + 1.0) * 0.5, (tmpVec3.y + 1.0) * 0.5);
        post.uniforms.uPlayerHeight.value = playerY;

        post.uniforms.uTime.value = animTime;
        post.uniforms.uSpeed.value = state === 'playing' ? speedNorm : 0.7;
        post.uniforms.uLateralVel.value = state === 'playing' ? Math.max(-1.0, Math.min(1.0, latVel * 0.06)) : 0;
        post.uniforms.uFever.value = sky.uniforms.uFever.value;
        post.uniforms.uShake.value = shakeSteps / 16.0;
    }

    function renderFloatingTexts() {
        const w = hudCanvas.width;
        const h = hudCanvas.height;
        hudCtx.clearRect(0, 0, w, h);
        if (!floatingTexts.length) return;

        hudCtx.save();
        hudCtx.font = '900 17px Orbitron, sans-serif';
        hudCtx.textAlign = 'center';
        hudCtx.textBaseline = 'middle';
        for (const ft of floatingTexts) {
            tmpVec3.set(ft.wx, ft.wy + ft.rise, ft.wz).project(camera);
            if (tmpVec3.z > 1) continue;
            const sx = (tmpVec3.x * 0.5 + 0.5) * w;
            const sy = (-tmpVec3.y * 0.5 + 0.5) * h;
            hudCtx.globalAlpha = Math.min(1, ft.life / 20);
            hudCtx.shadowColor = ft.color;
            hudCtx.shadowBlur = 12;
            hudCtx.fillStyle = ft.color;
            hudCtx.fillText(ft.text, sx, sy);
        }
        hudCtx.restore();
    }

    // Main always-running render loop (menu showcase + fixed-step 60Hz gameplay)
    function frame(now) {
        if (!lastFrameTime) lastFrameTime = now;
        const elapsed = Math.min(100, Math.max(0, now - lastFrameTime));
        lastFrameTime = now;

        if (state === 'playing') {
            accumulator += elapsed;
            let steps = 0;
            while (accumulator >= FIXED_STEP && steps < 5 && state === 'playing') {
                stepPhysics();
                accumulator -= FIXED_STEP;
                steps++;
            }
        }

        syncScene(Math.min(0.05, elapsed / 1000));
        post.render(scene, camera);
        renderFloatingTexts();

        rafId = requestAnimationFrame(frame);
    }

    // -------------------------------------------------------------------------
    // Responsive Resize Observer
    // -------------------------------------------------------------------------
    function handleResize() {
        const w = Math.max(280, Math.round(canvasWrap.clientWidth || 800));
        const h = Math.max(160, Math.round(canvasWrap.clientHeight || 460));
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setPixelRatio(pixelRatio);
        renderer.setSize(w, h, false);
        post.resize(w * pixelRatio, h * pixelRatio);
        hudCanvas.width = w;
        hudCanvas.height = h;
    }

    if (window.ResizeObserver) {
        new ResizeObserver(handleResize).observe(canvasWrap);
    } else {
        window.addEventListener('resize', handleResize);
    }

    // -------------------------------------------------------------------------
    // Input Handling (verbatim keyboard, swipe & touch buttons)
    // -------------------------------------------------------------------------
    window.addEventListener('keydown', (e) => {
        if (state !== 'playing') {
            if ((e.code === 'Space' || e.code === 'Enter') && !overlay.classList.contains('hidden') && !document.getElementById('argan-quick-login-modal')) {
                const activeEl = document.activeElement;
                if (!activeEl || !['INPUT', 'TEXTAREA'].includes(activeEl.tagName)) {
                    e.preventDefault();
                    startGame();
                }
            }
            return;
        }
        if (['ArrowLeft', 'KeyA'].includes(e.code)) { e.preventDefault(); moveLane(-1); }
        else if (['ArrowRight', 'KeyD'].includes(e.code)) { e.preventDefault(); moveLane(1); }
        else if (['ArrowUp', 'KeyW', 'Space'].includes(e.code)) { e.preventDefault(); requestJump(); }
        else if (['ArrowDown', 'KeyS'].includes(e.code)) { e.preventDefault(); requestSlide(); }
    });

    let swipeStartX = null, swipeStartY = null, swipeConsumed = false;
    canvas.addEventListener('touchstart', (e) => {
        if (e.touches.length === 0) return;
        swipeStartX = e.touches[0].clientX;
        swipeStartY = e.touches[0].clientY;
        swipeConsumed = false;
    }, { passive: true });
    canvas.addEventListener('touchmove', (e) => {
        if (swipeStartX === null || swipeConsumed || e.touches.length === 0) return;
        const dx = e.touches[0].clientX - swipeStartX;
        const dy = e.touches[0].clientY - swipeStartY;
        if (Math.abs(dx) > 22 || Math.abs(dy) > 22) {
            swipeConsumed = true;
            if (Math.abs(dx) > Math.abs(dy)) moveLane(dx < 0 ? -1 : 1);
            else if (dy < 0) requestJump();
            else requestSlide();
        }
    }, { passive: true });
    const resetSwipe = () => { swipeStartX = null; swipeStartY = null; swipeConsumed = false; };
    window.addEventListener('touchend', resetSwipe, { passive: true });
    window.addEventListener('touchcancel', resetSwipe, { passive: true });
    window.addEventListener('blur', resetSwipe);

    function bindActionBtn(id, fn) {
        const el = document.getElementById(id);
        if (!el) return;
        el.addEventListener('pointerdown', (e) => {
            e.preventDefault();
            e.stopPropagation();
            el.classList.add('active');
            fn();
        });
        const clear = () => el.classList.remove('active');
        el.addEventListener('pointerup', clear);
        el.addEventListener('pointercancel', clear);
        el.addEventListener('pointerleave', clear);
    }
    bindActionBtn('btn-left', () => moveLane(-1));
    bindActionBtn('btn-right', () => moveLane(1));
    bindActionBtn('btn-jump', requestJump);
    bindActionBtn('btn-slide', requestSlide);

    async function fetchTopScores() {
        const box = document.getElementById('top-scores-box');
        try {
            const res = await fetch('/api/scores?game=' + encodeURIComponent(GAME_NAME));
            if (!res.ok) return;
            const data = await res.json();
            const arr = Array.isArray(data) ? data : (data.scores || []);
            const list = arr.slice(0, 5);
            if (list.length === 0) {
                box.innerHTML = '<div style="justify-content:center;color:#64748b;">Zatím žádné rekordy — buď první!</div>';
                return;
            }
            const esc = str => String(str || '').replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
            box.innerHTML = '<div style="justify-content:center;color:#ffe600;font-weight:700;margin-bottom:4px;">🏆 TOP REKORDY</div>' +
                list.map((s, i) => `<div><span>#${i + 1} ${esc(s.player)}</span><strong>${Number(s.score).toLocaleString('cs-CZ')}</strong></div>`).join('');
        } catch (_) {}
    }

    // Read-only diagnostic hook for automated testing & inspection
    Object.defineProperty(window, '__NEON_RUSH_DEBUG', {
        get() {
            return {
                state,
                score: Math.floor(score),
                bananas,
                targetLane,
                laneX: Number(laneX.toFixed(3)),
                playerY: Number(playerY.toFixed(3)),
                sliding: slideSteps > 0,
                obstacles: obstacles.length,
                pickups: pickups.length,
                rtMode,
                rtEnabled: isRTEnabled(),
                motionBlur: motionBlurOn,
                lut: GFX.LUT_PRESETS[activeLutIdx].id,
                gpuInfo: {
                    shortName: gpuInfo.shortName,
                    tier: gpuInfo.tier,
                    rtCapable: gpuInfo.rtCapable,
                    hasWebGPU: gpuInfo.hasWebGPU,
                    isSoftware: gpuInfo.isSoftware,
                    rawRenderer: gpuInfo.rawRenderer,
                    rtSteps: gpuInfo.rtSteps,
                },
            };
        },
    });

    if (window.ArganSoundtrack) {
        window.ArganSoundtrack.init('minion-rush', { button: document.getElementById('rush-music-btn') });
    }
    refreshGFXControls();
    handleResize();
    fetchTopScores();
    rafId = requestAnimationFrame(frame);
})();
