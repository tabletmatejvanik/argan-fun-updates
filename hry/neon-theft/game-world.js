// Cyber Theft 3D - World, PBR Entities, FPV Viewmodels & Physics Core (ct7)
window.createCyberTheftWorld = function (gpuBadge, gfxSelect, glCanvas) {
    'use strict';
    const BLOCK = 52;
    const GRID = 16; // 16x16 blocks = 832m x 832m rich open world
    const WORLD = BLOCK * GRID;
    const HALF_WORLD = WORLD * 0.5;

    let renderer, scene, camera, sunLight, hemiLight, playerSpotLight;
    let fpvWeaponGroup = null, fpvBarrel = null, fpvAccentMat = null, fpvFlash = null;
    let fpvDashGroup = null, fpvWheel = null, fpvDashLedMat = null;
    let maxAniso = 8;
    let textures = {};
    let materials = {};

    async function detectBackendBadge() {
        let hasVulkanWebGPU = false;
        if (navigator.gpu) {
            try {
                const ad = await navigator.gpu.requestAdapter();
                if (ad) hasVulkanWebGPU = true;
            } catch (_) {}
        }
        gpuBadge.textContent = hasVulkanWebGPU ? '⚡ Vulkan / WebGPU PBR' : '🔷 Three.js WebGL2 PBR';
    }
    detectBackendBadge();

    function loadTex(url, repeatX = 1, repeatY = 1, isColor = true) {
        const loader = new THREE.TextureLoader();
        const t = loader.load(url);
        t.wrapS = THREE.RepeatWrapping;
        t.wrapT = THREE.RepeatWrapping;
        t.repeat.set(repeatX, repeatY);
        t.anisotropy = maxAniso;
        if (isColor && THREE.SRGBColorSpace) {
            t.colorSpace = THREE.SRGBColorSpace;
        }
        return t;
    }

    function initThreeEngine() {
        renderer = new THREE.WebGLRenderer({
            canvas: glCanvas,
            antialias: true,
            powerPreference: 'high-performance'
        });
        renderer.setSize(900, 500, false);
        renderer.shadowMap.enabled = true;
        renderer.shadowMap.type = THREE.PCFSoftShadowMap;
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        renderer.toneMappingExposure = 1.15;
        maxAniso = Math.min(16, renderer.capabilities.getMaxAnisotropy() || 8);

        scene = new THREE.Scene();
        scene.background = new THREE.Color(0x12182e);
        scene.fog = new THREE.FogExp2(0x161b33, 0.0038);

        camera = new THREE.PerspectiveCamera(72, 900 / 500, 0.15, 420);
        scene.add(camera);

        // 1st-person cyber weapon viewmodel (attached to camera, shown on foot in FPV)
        fpvWeaponGroup = new THREE.Group();
        const fpvMetal = new THREE.MeshStandardMaterial({ color: 0x64748b, emissive: 0x162033, emissiveIntensity: 0.45, metalness: 0.80, roughness: 0.26 });
        const fpvSlideMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, emissive: 0x1e293b, emissiveIntensity: 0.35, metalness: 0.88, roughness: 0.20 });
        const fpvGrip = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.65, metalness: 0.25 });
        fpvAccentMat = new THREE.MeshBasicMaterial({ color: 0x00f0ff });
        const fpvBody = new THREE.Mesh(new THREE.BoxGeometry(0.088, 0.092, 0.34), fpvMetal);
        const fpvUpper = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.044, 0.30), fpvSlideMat);
        fpvUpper.position.set(0, 0.052, -0.015);
        const fpvHandguard = new THREE.Mesh(new THREE.BoxGeometry(0.082, 0.058, 0.19), fpvGrip);
        fpvHandguard.position.set(0, -0.004, -0.18);
        fpvBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.020, 0.024, 0.28, 12), fpvSlideMat);
        fpvBarrel.rotation.x = Math.PI * 0.5;
        fpvBarrel.position.set(0, 0.032, -0.30);
        const fpvMuzzle = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.055, 10), fpvGrip);
        fpvMuzzle.rotation.x = Math.PI * 0.5;
        fpvMuzzle.position.set(0, 0.032, -0.43);
        const fpvStripL = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.014, 0.24), fpvAccentMat);
        fpvStripL.position.set(-0.046, 0.025, -0.02);
        const fpvStripR = fpvStripL.clone();
        fpvStripR.position.x = 0.046;
        // Holographic reflex sight frame
        const optBase = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.014, 0.075), fpvGrip);
        optBase.position.set(0, 0.080, 0.01);
        const optL = new THREE.Mesh(new THREE.BoxGeometry(0.007, 0.038, 0.050), fpvMetal);
        optL.position.set(-0.022, 0.102, 0.01);
        const optR = optL.clone();
        optR.position.x = 0.022;
        const optTop = new THREE.Mesh(new THREE.BoxGeometry(0.051, 0.007, 0.050), fpvMetal);
        optTop.position.set(0, 0.121, 0.01);
        const optDot = new THREE.Mesh(new THREE.SphereGeometry(0.005, 6, 6), fpvAccentMat);
        optDot.position.set(0, 0.102, 0.01);
        const fpvMag = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.15, 0.068), fpvGrip);
        fpvMag.position.set(0, -0.105, -0.04);
        fpvMag.rotation.x = 0.22;
        fpvFlash = new THREE.Mesh(new THREE.SphereGeometry(0.075, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffea88 }));
        fpvFlash.position.set(0, 0.032, -0.49);
        fpvFlash.visible = false;
        fpvWeaponGroup.add(fpvBody, fpvUpper, fpvHandguard, fpvBarrel, fpvMuzzle, fpvStripL, fpvStripR, optBase, optL, optR, optTop, optDot, fpvMag, fpvFlash);
        fpvWeaponGroup.position.set(0.24, -0.19, -0.39);
        fpvWeaponGroup.rotation.set(0.02, 0.08, 0);
        fpvWeaponGroup.visible = false;
        camera.add(fpvWeaponGroup);

        // 1st-person cockpit steering wheel & digital instrument cluster (shown in car in FPV)
        fpvDashGroup = new THREE.Group();
        const dashMat = new THREE.MeshStandardMaterial({ color: 0x161f33, emissive: 0x090e1a, emissiveIntensity: 0.4, roughness: 0.42, metalness: 0.65 });
        const dashTrim = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.32, metalness: 0.80 });
        const dashBar = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.11, 0.18), dashMat);
        dashBar.position.set(0, -0.355, -0.60);
        const dashHood = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.055, 0.14), dashTrim);
        dashHood.position.set(0, -0.275, -0.57);
        fpvDashLedMat = new THREE.MeshBasicMaterial({ color: 0x00f0ff });
        const dashLed = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.013, 0.018), fpvDashLedMat);
        dashLed.position.set(0, -0.302, -0.515);
        const clusterScreen = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.036, 0.012), new THREE.MeshBasicMaterial({ color: 0x0b1730 }));
        clusterScreen.position.set(0, -0.285, -0.505);
        fpvWheel = new THREE.Group();
        fpvWheel.position.set(0, -0.255, -0.40);
        fpvWheel.rotation.x = -0.20;
        const rim = new THREE.Mesh(new THREE.TorusGeometry(0.128, 0.017, 10, 24), new THREE.MeshStandardMaterial({ color: 0x263349, roughness: 0.48, metalness: 0.45 }));
        const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.038, 0.026, 12), dashTrim);
        hub.rotation.x = Math.PI * 0.5;
        const sp1 = new THREE.Mesh(new THREE.BoxGeometry(0.236, 0.021, 0.016), dashTrim);
        const sp2 = new THREE.Mesh(new THREE.BoxGeometry(0.021, 0.118, 0.016), dashTrim);
        sp2.position.set(0, -0.058, 0);
        const topMark = new THREE.Mesh(new THREE.BoxGeometry(0.020, 0.036, 0.036), new THREE.MeshBasicMaterial({ color: 0xff007f }));
        topMark.position.set(0, 0.128, 0);
        fpvWheel.add(rim, hub, sp1, sp2, topMark);
        fpvDashGroup.add(dashBar, dashHood, dashLed, clusterScreen, fpvWheel);
        fpvDashGroup.visible = false;
        camera.add(fpvDashGroup);

        // Hemisphere sky/ground GI bounce
        hemiLight = new THREE.HemisphereLight(0x9ec5ff, 0x2b1e38, 1.05);
        scene.add(hemiLight);

        // Warm golden-hour directional sun with shadow map
        sunLight = new THREE.DirectionalLight(0xffe6b8, 2.1);
        sunLight.position.set(120, 160, 100);
        sunLight.castShadow = true;
        sunLight.shadow.mapSize.width = 2048;
        sunLight.shadow.mapSize.height = 2048;
        sunLight.shadow.camera.near = 10;
        sunLight.shadow.camera.far = 360;
        const d = 110;
        sunLight.shadow.camera.left = -d;
        sunLight.shadow.camera.right = d;
        sunLight.shadow.camera.top = d;
        sunLight.shadow.camera.bottom = -d;
        sunLight.shadow.bias = -0.0005;
        scene.add(sunLight);
        scene.add(sunLight.target);

        // Dynamic car headlight / player flashlight SpotLight
        playerSpotLight = new THREE.SpotLight(0xfff6d6, 3.5, 65, Math.PI / 4.2, 0.45, 1.2);
        playerSpotLight.castShadow = false;
        scene.add(playerSpotLight);
        scene.add(playerSpotLight.target);

        // Load real high-resolution PNG PBR textures
        const bust = '?v=20261115h';
        textures.asphalt = loadTex('assets/asphalt_road.png' + bust, GRID, GRID, true);
        textures.asphaltNorm = loadTex('assets/asphalt_normal.png' + bust, GRID, GRID, false);
        textures.sidewalk = loadTex('assets/sidewalk_pavers.png' + bust, 4, 4, true);
        textures.sidewalkNorm = loadTex('assets/sidewalk_normal.png' + bust, 4, 4, false);
        textures.cyberFacade = loadTex('assets/skyscraper_cyber.png' + bust, 1, 1, true);
        textures.cyberEmissive = loadTex('assets/skyscraper_emissive.png' + bust, 1, 1, true);
        textures.cyberNorm = loadTex('assets/skyscraper_normal.png' + bust, 1, 1, false);
        textures.brickFacade = loadTex('assets/skyscraper_brick.png' + bust, 1, 1, true);
        textures.brickNorm = loadTex('assets/skyscraper_brick_normal.png' + bust, 1, 1, false);
        textures.parkGrass = loadTex('assets/park_grass.png' + bust, 2, 2, true);
        textures.rampHazard = loadTex('assets/ramp_hazard.png' + bust, 1, 2, true);
        textures.carFlake = loadTex('assets/car_paint_flake.png' + bust, 1, 1, true);

        materials.road = new THREE.MeshStandardMaterial({
            map: textures.asphalt,
            normalMap: textures.asphaltNorm,
            normalScale: new THREE.Vector2(0.85, 0.85),
            roughness: 0.42,
            metalness: 0.12
        });
        materials.sidewalk = new THREE.MeshStandardMaterial({
            map: textures.sidewalk,
            normalMap: textures.sidewalkNorm,
            normalScale: new THREE.Vector2(0.75, 0.75),
            roughness: 0.72,
            metalness: 0.05
        });
        materials.park = new THREE.MeshStandardMaterial({
            map: textures.parkGrass,
            roughness: 0.85,
            metalness: 0.02
        });
        materials.ramp = new THREE.MeshStandardMaterial({
            map: textures.rampHazard,
            roughness: 0.35,
            metalness: 0.3,
            emissive: new THREE.Color(0x221a00)
        });
        materials.roof = new THREE.MeshStandardMaterial({
            map: textures.sidewalk,
            roughness: 0.8,
            metalness: 0.1,
            color: new THREE.Color(0x8892a6)
        });

        // Glowing Sun Disc & Sunset Horizon Sky Dome
        const sunGeo = new THREE.SphereGeometry(22, 24, 24);
        const sunMat = new THREE.MeshBasicMaterial({ color: 0xffdd77, fog: false });
        const sunMesh = new THREE.Mesh(sunGeo, sunMat);
        sunMesh.position.set(HALF_WORLD + 240, 175, HALF_WORLD + 220);
        scene.add(sunMesh);

        applyGraphicsQuality(gfxQuality);
    }

    // Graphics Quality Settings (Pixelated / Normal / Simple RT / PTT)
    let gfxQuality = localStorage.getItem('argan_theft_gfx') || 'normal';
    if (gfxSelect) {
        gfxSelect.value = gfxQuality;
        gfxSelect.addEventListener('change', () => applyGraphicsQuality(gfxSelect.value));
    }

    function applyGraphicsQuality(q) {
        gfxQuality = q;
        localStorage.setItem('argan_theft_gfx', q);
        if (!renderer) return;
        if (q === 'pixelated') {
            renderer.setSize(320, 178, false);
            glCanvas.style.imageRendering = 'pixelated';
            renderer.shadowMap.enabled = false;
            renderer.toneMappingExposure = 1.05;
            if (materials.road) materials.road.roughness = 0.65;
        } else if (q === 'normal') {
            renderer.setSize(900, 500, false);
            glCanvas.style.imageRendering = 'auto';
            renderer.shadowMap.enabled = false;
            renderer.toneMappingExposure = 1.15;
            if (materials.road) materials.road.roughness = 0.45;
        } else if (q === 'rt') {
            renderer.setSize(900, 500, false);
            glCanvas.style.imageRendering = 'auto';
            renderer.shadowMap.enabled = true;
            renderer.toneMappingExposure = 1.22;
            if (materials.road) materials.road.roughness = 0.22;
        } else if (q === 'ptt') {
            renderer.setSize(900, 500, false);
            glCanvas.style.imageRendering = 'auto';
            renderer.shadowMap.enabled = true;
            renderer.toneMappingExposure = 1.38;
            if (materials.road) {
                materials.road.roughness = 0.12;
                materials.road.metalness = 0.35;
            }
        }
    }

    // ========================================================================
    // UV-MAPPED 3D CITY BUILDER (SKYSCRAPERS, PARKS, STUNT RAMPS, BARRELS)
    // ========================================================================
    let worldGroup = null;
    let buildings = [];
    let ramps = [];
    let barrels = [];
    let repairPickups = [];
    let garages = [];
    let gpsArrows = [];
    let missionBeaconMesh = null;
    let chopper = null;

    function createTiledBuildingMesh(w, h, d, isBrick, tintHex) {
        const geo = new THREE.BoxGeometry(w, h, d);
        // Scale UVs per face so windows never stretch!
        const uv = geo.attributes.uv;
        const repX = Math.max(1, Math.round(w / 14));
        const repZ = Math.max(1, Math.round(d / 14));
        const repY = Math.max(1, Math.round(h / 14));
        // BoxGeometry face order: 0:+X, 1:-X, 2:+Y(top), 3:-Y(bottom), 4:+Z, 5:-Z
        for (let face = 0; face < 6; face++) {
            const base = face * 4;
            let rx = repX, ry = repY;
            if (face === 0 || face === 1) { rx = repZ; ry = repY; }
            else if (face === 2 || face === 3) { rx = 2; ry = 2; }
            for (let i = 0; i < 4; i++) {
                const u = uv.getX(base + i);
                const v = uv.getY(base + i);
                uv.setXY(base + i, u * rx, v * ry);
            }
        }
        uv.needsUpdate = true;

        // Share the loaded Texture instance directly (do NOT clone before async image finishes loading!)
        const wallTex = isBrick ? textures.brickFacade : textures.cyberFacade;
        const normTex = isBrick ? textures.brickNorm : textures.cyberNorm;

        const wallMat = new THREE.MeshStandardMaterial({
            map: wallTex,
            normalMap: normTex,
            normalScale: new THREE.Vector2(0.85, 0.85),
            emissiveMap: isBrick ? null : textures.cyberEmissive,
            emissive: isBrick ? new THREE.Color(0x181210) : new THREE.Color(0xffffff),
            emissiveIntensity: isBrick ? 0.35 : 0.85,
            color: new THREE.Color(tintHex),
            roughness: isBrick ? 0.62 : 0.24,
            metalness: isBrick ? 0.12 : 0.45
        });

        const mats = [wallMat, wallMat, materials.roof, materials.roof, wallMat, wallMat];
        const mesh = new THREE.Mesh(geo, mats);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        return mesh;
    }

    function buildCity() {
        if (worldGroup) scene.remove(worldGroup);
        worldGroup = new THREE.Group();
        scene.add(worldGroup);

        buildings = [];
        ramps = [];
        barrels = [];
        repairPickups = [];
        garages = [];

        // Dark Outer Horizon Apron outside the 832m x 832m city grid
        const apronGeo = new THREE.PlaneGeometry(WORLD + 480, WORLD + 480);
        const apronMat = new THREE.MeshStandardMaterial({ color: 0x101420, roughness: 0.85, metalness: 0.1 });
        const apronMesh = new THREE.Mesh(apronGeo, apronMat);
        apronMesh.rotation.x = -Math.PI / 2;
        apronMesh.position.set(HALF_WORLD, -0.04, HALF_WORLD);
        worldGroup.add(apronMesh);

        // Exact 832m x 832m (16x16 blocks of 52m) Textured Asphalt Road Ground Plane
        // Matches 100% with the 34m x 34m sidewalks and 18m 2-lane roads + crosswalks!
        const roadGeo = new THREE.PlaneGeometry(WORLD, WORLD);
        const roadMesh = new THREE.Mesh(roadGeo, materials.road);
        roadMesh.rotation.x = -Math.PI / 2;
        roadMesh.position.set(HALF_WORLD, 0, HALF_WORLD);
        roadMesh.receiveShadow = true;
        worldGroup.add(roadMesh);

        const sidewalkGeo = new THREE.BoxGeometry(34, 0.36, 34);
        const treeTrunkGeo = new THREE.CylinderGeometry(0.35, 0.5, 3.2, 7);
        const treeTrunkMat = new THREE.MeshStandardMaterial({ color: 0x5c3a21, roughness: 0.9 });
        const treeCrownGeo = new THREE.ConeGeometry(2.6, 5.5, 8);
        const treeCrownMat = new THREE.MeshStandardMaterial({ color: 0x1db954, roughness: 0.7 });

        const poleGeo = new THREE.CylinderGeometry(0.12, 0.16, 6.2, 6);
        const poleMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.8, roughness: 0.3 });
        const lampGeo = new THREE.BoxGeometry(1.2, 0.18, 0.45);
        const lampMat = new THREE.MeshBasicMaterial({ color: 0xffe484 });

        const rampGeo = new THREE.BoxGeometry(5.2, 0.5, 9.5);
        const barrelGeo = new THREE.CylinderGeometry(0.65, 0.65, 1.7, 12);
        const barrelMat = new THREE.MeshStandardMaterial({
            color: 0xff2222, roughness: 0.35, metalness: 0.4,
            emissive: 0x440505
        });

        const tints = [0xffffff, 0xdbeafe, 0xfef3c7, 0xfce7f3, 0xe0e7ff];
        const neonCols = [0x00f0ff, 0xff007f, 0xffbe0b, 0x00ff88, 0xa855f7];

        for (let gx = 0; gx < GRID; gx++) {
            for (let gz = 0; gz < GRID; gz++) {
                const bx = gx * BLOCK + 26;
                const bz = gz * BLOCK + 26;

                // Streetlights on every other block corner along the sidewalk edge
                if ((gx + gz) % 2 === 0) {
                    const lx = bx - 16.2;
                    const lz = bz - 16.2;
                    const pole = new THREE.Mesh(poleGeo, poleMat);
                    pole.position.set(lx, 3.1, lz);
                    const lamp = new THREE.Mesh(lampGeo, lampMat);
                    lamp.position.set(lx - 0.4, 6.2, lz);
                    worldGroup.add(pole, lamp);
                }

                // Keep central spawn intersection clear & make every 6th block a Central Park with Ramps!
                const isPark = ((gx + gz * 3) % 6 === 0);

                if (isPark) {
                    const parkMesh = new THREE.Mesh(sidewalkGeo, materials.park);
                    parkMesh.position.set(bx, 0.18, bz);
                    parkMesh.receiveShadow = true;
                    worldGroup.add(parkMesh);

                    // 4 Park Trees
                    for (const [tx, tz] of [[-10, -10], [10, -10], [-10, 10], [10, 10]]) {
                        const trunk = new THREE.Mesh(treeTrunkGeo, treeTrunkMat);
                        trunk.position.set(bx + tx, 1.6, bz + tz);
                        const crown = new THREE.Mesh(treeCrownGeo, treeCrownMat);
                        crown.position.set(bx + tx, 5.0, bz + tz);
                        crown.castShadow = true;
                        worldGroup.add(trunk, crown);
                    }

                    // Glowing Stunt Jump Ramp next to the park!
                    const rampMesh = new THREE.Mesh(rampGeo, materials.ramp);
                    const rYaw = (gx % 2 === 0) ? 0 : Math.PI / 2;
                    rampMesh.position.set(bx, 1.35, bz);
                    rampMesh.rotation.set(-0.32, rYaw, 0, 'YXZ');
                    worldGroup.add(rampMesh);
                    ramps.push({ x: bx, z: bz, r: 5.5, yaw: rYaw });

                    // Repair / Armor Pickup in the park
                    const repMesh = new THREE.Mesh(
                        new THREE.OctahedronGeometry(1.1, 0),
                        new THREE.MeshBasicMaterial({ color: 0x00ff88, wireframe: false })
                    );
                    repMesh.position.set(bx + 8, 1.6, bz);
                    worldGroup.add(repMesh);
                    repairPickups.push({ x: bx + 8, z: bz, mesh: repMesh, cd: 0 });

                    // Pay 'n' Spray / Neon Customs Garage Arch on select park blocks!
                    if ((gx + gz) % 4 === 0) {
                        const gGroup = new THREE.Group();
                        const archMat = new THREE.MeshBasicMaterial({ color: 0x00f0ff });
                        const pillarGeo = new THREE.BoxGeometry(0.9, 5.2, 6.5);
                        const pL = new THREE.Mesh(pillarGeo, archMat);
                        pL.position.set(-4.2, 2.6, 0);
                        const pR = new THREE.Mesh(pillarGeo, archMat);
                        pR.position.set(4.2, 2.6, 0);
                        const roofArch = new THREE.Mesh(
                            new THREE.BoxGeometry(9.6, 0.9, 6.8),
                            new THREE.MeshBasicMaterial({ color: 0xff007f })
                        );
                        roofArch.position.set(0, 5.3, 0);
                        gGroup.add(pL, pR, roofArch);
                        gGroup.position.set(bx - 10, 0.36, bz);
                        worldGroup.add(gGroup);
                        garages.push({ x: bx - 10, z: bz, cd: 0, mesh: roofArch });
                    }
                    continue;
                }

                // Raised Concrete Paver Sidewalk
                const sw = new THREE.Mesh(sidewalkGeo, materials.sidewalk);
                sw.position.set(bx, 0.18, bz);
                sw.receiveShadow = true;
                worldGroup.add(sw);

                // Skyscraper Building with Real UV-Tiled Facade
                const w = 24 + ((gx * 5 + gz) % 4);
                const d = 24 + ((gx + gz * 7) % 4);
                const h = 22 + ((gx * 13 + gz * 19) % 42);
                const isBrick = ((gx + gz) % 3 === 1);
                const tint = tints[(gx + gz) % tints.length];

                const bMesh = createTiledBuildingMesh(w, h, d, isBrick, tint);
                bMesh.position.set(bx, h * 0.5 + 0.36, bz);
                worldGroup.add(bMesh);

                // Glowing Neon Roof Crown
                const neonColor = neonCols[(gx * 3 + gz) % neonCols.length];
                const crownGeo = new THREE.BoxGeometry(w + 0.6, 0.7, d + 0.6);
                const crownMat = new THREE.MeshBasicMaterial({ color: neonColor });
                const crownMesh = new THREE.Mesh(crownGeo, crownMat);
                crownMesh.position.set(bx, h + 0.7, bz);
                worldGroup.add(crownMesh);

                // Cyber Neon Rooftop Billboard on tall skyscrapers
                if (h > 44 && (gx + gz) % 2 === 0) {
                    const billMesh = new THREE.Mesh(
                        new THREE.BoxGeometry(w * 0.65, 4.5, 0.45),
                        new THREE.MeshBasicMaterial({ color: neonCols[(gx + gz * 2) % neonCols.length] })
                    );
                    billMesh.position.set(bx, h + 3.2, bz + d * 0.42);
                    worldGroup.add(billMesh);
                }

                buildings.push({ x: bx, z: bz, w, d, h });

                // Explosive Red Fuel Barrels on some street corners
                if ((gx * 7 + gz * 11) % 5 === 0) {
                    const brX = bx - w * 0.5 - 2.2;
                    const brZ = bz - d * 0.5 - 2.2;
                    const brMesh = new THREE.Mesh(barrelGeo, barrelMat);
                    brMesh.position.set(brX, 1.0, brZ);
                    brMesh.castShadow = true;
                    worldGroup.add(brMesh);
                    barrels.push({ x: brX, z: brZ, mesh: brMesh, alive: true });
                }
            }
        }

        // 3D Mission Sky Beacon Cylinder
        const beaconGeo = new THREE.CylinderGeometry(3.2, 3.2, 65, 20, 1, true);
        const beaconMat = new THREE.MeshBasicMaterial({
            color: 0x00ff88, transparent: true, opacity: 0.42, side: THREE.DoubleSide, depthWrite: false
        });
        missionBeaconMesh = new THREE.Mesh(beaconGeo, beaconMat);
        missionBeaconMesh.position.set(150, 32, 150);
        worldGroup.add(missionBeaconMesh);

        // 3 Floating 3D GPS Road Chevron Arrows ahead of the player
        gpsArrows = [];
        const arrowShape = new THREE.ConeGeometry(0.95, 2.4, 4);
        arrowShape.rotateX(Math.PI / 2);
        for (let i = 0; i < 3; i++) {
            const aMat = new THREE.MeshBasicMaterial({ color: 0x00ff88, transparent: true, opacity: 0.85 - i * 0.2 });
            const aMesh = new THREE.Mesh(arrowShape, aMat);
            worldGroup.add(aMesh);
            gpsArrows.push(aMesh);
        }
    }

    // ========================================================================
    // MULTI-PART 3D VEHICLES, CHARACTERS, HELICOPTER & ENTITIES
    // ========================================================================
    let entityGroup = null;
    let cars = [];
    let peds = [];
    let bullets = [];
    let particles = [];
    let pickups = [];
    let skidmarks = [];

    const wheelGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.36, 14);
    wheelGeo.rotateZ(Math.PI / 2);
    const wheelMat = new THREE.MeshStandardMaterial({ color: 0x151821, roughness: 0.8, metalness: 0.2 });
    const rimGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.38, 8);
    rimGeo.rotateZ(Math.PI / 2);
    const rimMat = new THREE.MeshStandardMaterial({ color: 0xdbe4f0, roughness: 0.2, metalness: 0.85 });

    function createCarMeshGroup(hexColor, isPolice, role) {
        const group = new THREE.Group();

        const bodyMat = new THREE.MeshStandardMaterial({
            map: isPolice ? null : textures.carFlake,
            color: new THREE.Color(hexColor),
            roughness: 0.18,
            metalness: 0.65
        });

        const hlMat = new THREE.MeshBasicMaterial({ color: 0xfff8d6 });
        const tlMat = new THREE.MeshBasicMaterial({ color: 0xff1a2e });
        const wheels = [];
        let chassis = null;
        let sirenLeft = null, sirenRight = null;

        if (!isPolice && role === 'bike') {
            // Archetype 4: Cyber Street Bike (2-wheel high-speed motorcycle with rider silhouette)
            chassis = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.58, 2.35), bodyMat);
            chassis.position.set(0, 0.72, 0);
            chassis.castShadow = true;
            group.add(chassis);

            const fairing = new THREE.Mesh(
                new THREE.BoxGeometry(0.68, 0.45, 0.9),
                new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.2, metalness: 0.8 })
            );
            fairing.position.set(0, 1.05, 0.65);
            fairing.rotation.x = -0.35;
            group.add(fairing);

            const rider = new THREE.Mesh(
                new THREE.BoxGeometry(0.52, 0.75, 0.55),
                new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5 })
            );
            rider.position.set(0, 1.32, -0.15);
            rider.rotation.x = 0.35;
            const helmet = new THREE.Mesh(
                new THREE.SphereGeometry(0.24, 10, 10),
                new THREE.MeshStandardMaterial({ color: hexColor, roughness: 0.15, metalness: 0.7 })
            );
            helmet.position.set(0, 1.78, 0.08);
            group.add(rider, helmet);

            const hl = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.18, 0.12), hlMat);
            hl.position.set(0, 0.96, 1.18);
            const tl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.16, 0.12), tlMat);
            tl.position.set(0, 0.92, -1.18);
            group.add(hl, tl);

            for (const [wz, isFront] of [[0.92, true], [-0.92, false]]) {
                const wPivot = new THREE.Group();
                wPivot.position.set(0, 0.42, wz);
                const tire = new THREE.Mesh(wheelGeo, wheelMat);
                const rim = new THREE.Mesh(rimGeo, new THREE.MeshBasicMaterial({ color: hexColor }));
                wPivot.add(tire, rim);
                group.add(wPivot);
                wheels.push({ pivot: wPivot, tire, isFront });
            }
            return { group, chassis, bodyMat, wheels, sirenLeft, sirenRight };
        }

        // Standard 4-wheel vehicles: Supercar ('supercar'), Muscle ('muscle'), Cyber SUV ('suv'), or Police
        const isSuv = role === 'suv' || role === 'swat' || role === 'tank';
        const isMuscle = role === 'muscle';
        const cW = isSuv ? 2.45 : 2.25;
        const cH = isSuv ? 0.92 : 0.68;
        const cD = isSuv ? 4.95 : 4.7;

        chassis = new THREE.Mesh(new THREE.BoxGeometry(cW, cH, cD), bodyMat);
        chassis.position.y = cH * 0.5 + 0.34;
        chassis.castShadow = true;
        chassis.receiveShadow = true;
        group.add(chassis);

        // Front hood slope / bumper splitter
        const splitter = new THREE.Mesh(
            new THREE.BoxGeometry(cW + 0.06, isSuv ? 0.34 : 0.18, 0.6),
            new THREE.MeshStandardMaterial({ color: 0x111520, roughness: 0.4, metalness: 0.6 })
        );
        splitter.position.set(0, 0.42, cD * 0.5 - 0.1);
        group.add(splitter);

        // Cabin / metallic glass
        const cabinMat = new THREE.MeshStandardMaterial({
            color: isPolice ? 0xf8fafc : 0x111a2e,
            roughness: 0.1,
            metalness: 0.85
        });
        const cabH = isSuv ? 0.72 : 0.56;
        const cabD = isSuv ? 2.85 : (isMuscle ? 1.95 : 2.25);
        const cabin = new THREE.Mesh(new THREE.BoxGeometry(cW - 0.36, cabH, cabD), cabinMat);
        cabin.position.set(0, cH + 0.34 + cabH * 0.45, isSuv ? -0.15 : -0.22);
        cabin.castShadow = true;
        group.add(cabin);

        // Archetype-specific styling details
        if (!isPolice) {
            if (isMuscle) {
                // Chrome Supercharger Blower Scoop on the hood
                const blower = new THREE.Mesh(
                    new THREE.BoxGeometry(0.68, 0.32, 0.85),
                    new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.95, roughness: 0.1 })
                );
                blower.position.set(0, cH + 0.45, 1.15);
                group.add(blower);
            } else if (isSuv) {
                // Cyber SUV Roof Rack & LED Lightbar
                const lightBar = new THREE.Mesh(
                    new THREE.BoxGeometry(1.6, 0.16, 0.24),
                    new THREE.MeshBasicMaterial({ color: 0x00f0ff })
                );
                lightBar.position.set(0, cH + cabH + 0.36, 0.95);
                group.add(lightBar);
            } else {
                // Supercar Rear Wing Spoiler & Neon Underglow Strip
                const wing = new THREE.Mesh(new THREE.BoxGeometry(2.18, 0.12, 0.44), bodyMat);
                wing.position.set(0, 1.24, -2.15);
                const underglow = new THREE.Mesh(
                    new THREE.BoxGeometry(2.1, 0.06, 3.8),
                    new THREE.MeshBasicMaterial({ color: hexColor })
                );
                underglow.position.set(0, 0.16, 0);
                group.add(wing, underglow);
            }
        }

        // Headlights & Taillights
        for (const sx of [-0.74, 0.74]) {
            const hl = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.2, 0.12), hlMat);
            hl.position.set(sx, 0.74, cD * 0.5);
            const tl = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.2, 0.12), tlMat);
            tl.position.set(sx, 0.76, -cD * 0.5);
            group.add(hl, tl);
        }

        // Police Lightbar / Tank Turret
        if (isPolice) {
            const sy = cH + cabH + 0.36;
            sirenLeft = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.18, 0.32), new THREE.MeshBasicMaterial({ color: 0xff1133 }));
            sirenLeft.position.set(-0.42, sy, -0.1);
            sirenRight = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.18, 0.32), new THREE.MeshBasicMaterial({ color: 0x1166ff }));
            sirenRight.position.set(0.42, sy, -0.1);
            group.add(sirenLeft, sirenRight);
            if (role === 'tank') {
                const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 3.5, 8), bodyMat);
                barrel.rotation.x = Math.PI / 2;
                barrel.position.set(0, sy - 0.05, 1.7);
                group.add(barrel);
            }
        }

        // 4 Rotating & Steering 3D Wheels
        const wxOff = cW * 0.5;
        for (const [wx, wz, isFront] of [
            [-wxOff, 1.44, true], [wxOff, 1.44, true],
            [-wxOff, -1.44, false], [wxOff, -1.44, false]
        ]) {
            const wPivot = new THREE.Group();
            wPivot.position.set(wx, 0.42, wz);
            const tire = new THREE.Mesh(wheelGeo, wheelMat);
            const rim = new THREE.Mesh(rimGeo, rimMat);
            wPivot.add(tire, rim);
            group.add(wPivot);
            wheels.push({ pivot: wPivot, tire, isFront });
        }

        return { group, chassis, bodyMat, wheels, sirenLeft, sirenRight };
    }

    function createCharacterMeshGroup(shirtHex, scale = 1.0) {
        const group = new THREE.Group();
        group.scale.set(scale, scale, scale);
        const pantsMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.7 });
        const shirtMat = new THREE.MeshStandardMaterial({ color: shirtHex, roughness: 0.45 });
        const skinMat = new THREE.MeshStandardMaterial({ color: 0xf1c27d, roughness: 0.5 });

        const legGeo = new THREE.BoxGeometry(0.28, 0.85, 0.28);
        const leftLeg = new THREE.Mesh(legGeo, pantsMat);
        leftLeg.position.set(-0.18, 0.45, 0);
        const rightLeg = new THREE.Mesh(legGeo, pantsMat);
        rightLeg.position.set(0.18, 0.45, 0);

        const torso = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.82, 0.38), shirtMat);
        torso.position.set(0, 1.25, 0);
        torso.castShadow = true;

        const head = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.44, 0.44), skinMat);
        head.position.set(0, 1.9, 0);

        // Gun in right hand
        const gun = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.18, 0.55), new THREE.MeshStandardMaterial({ color: 0x111111, metalness: 0.8 }));
        gun.position.set(0.42, 1.28, 0.35);

        group.add(leftLeg, rightLeg, torso, head, gun);
        return { group, leftLeg, rightLeg };
    }

    let playerChar = null;

    function spawnEntities() {
        if (entityGroup) scene.remove(entityGroup);
        entityGroup = new THREE.Group();
        scene.add(entityGroup);

        cars = [];
        peds = [];
        bullets = [];
        particles = [];
        pickups = [];
        skidmarks = [];
        chopper = null;

        // Player 3D Character
        playerChar = createCharacterMeshGroup(0xff007f, 1.08);
        entityGroup.add(playerChar.group);

        const carPalette = [0xff2a6d, 0x05d9e8, 0xffc857, 0xe2e8f0, 0x9d4edd, 0x00ff88, 0xff6b35, 0x38bdf8];
        const archetypes = [
            { role: 'supercar', name: 'Infernus V12 Supercar', maxSpd: 68, hp: 10 },
            { role: 'muscle', name: 'Sabre Turbo Muscle', maxSpd: 58, hp: 12 },
            { role: 'suv', name: 'Cyber Patriot 4x4', maxSpd: 50, hp: 18 },
            { role: 'bike', name: 'NRG-900 CyberBike', maxSpd: 74, hp: 7 },
            { role: 'supercar', name: 'Banshee TwinTurbo', maxSpd: 65, hp: 10 }
        ];

        for (let i = 0; i < 65; i++) {
            const alongZ = i % 2 === 0;
            const roadIdx = (i % (GRID - 1)) + 1;
            const lane = roadIdx * BLOCK + (alongZ ? 3.4 : -3.4);
            const pos = 52 + Math.random() * (WORLD - 104);
            const colHex = carPalette[i % carPalette.length];
            const arch = archetypes[i % archetypes.length];
            const meshData = createCarMeshGroup(colHex, false, arch.role);
            entityGroup.add(meshData.group);

            const c = {
                x: alongZ ? lane : pos,
                y: 0,
                z: alongZ ? pos : lane,
                vx: 0, vy: 0, vz: 0,
                yaw: alongZ ? (i % 4 === 0 ? 0 : Math.PI) : (i % 4 === 1 ? Math.PI / 2 : -Math.PI / 2),
                speed: 0, steerAngle: 0, wheelSpin: 0, pitch: 0, roll: 0,
                hp: arch.hp, aiCruise: 14 + (i % 5) * 2.5,
                isPolice: false, role: arch.role,
                maxSpd: arch.maxSpd,
                name: arch.name,
                meshData
            };
            cars.push(c);
        }

        // Spawn a Supercar AND a Cyber Street Bike right next to the player at start!
        const starterMesh = createCarMeshGroup(0x00f0ff, false, 'supercar');
        entityGroup.add(starterMesh.group);
        cars.unshift({
            x: HALF_WORLD + 5.5, y: 0, z: HALF_WORLD + 4.0,
            vx: 0, vy: 0, vz: 0, yaw: 0,
            speed: 0, steerAngle: 0, wheelSpin: 0, pitch: 0, roll: 0,
            hp: 14, aiCruise: 0, isPolice: false, role: 'supercar', maxSpd: 68,
            name: 'Cyber Roadster ZX', meshData: starterMesh
        });

        const bikeMesh = createCarMeshGroup(0xff007f, false, 'bike');
        entityGroup.add(bikeMesh.group);
        cars.unshift({
            x: HALF_WORLD - 5.2, y: 0, z: HALF_WORLD + 4.0,
            vx: 0, vy: 0, vz: 0, yaw: 0,
            speed: 0, steerAngle: 0, wheelSpin: 0, pitch: 0, roll: 0,
            hp: 9, aiCruise: 0, isPolice: false, role: 'bike', maxSpd: 75,
            name: 'NRG-900 CyberBike', meshData: bikeMesh
        });

        for (let i = 0; i < 75; i++) {
            const road = ((i % (GRID - 1)) + 1) * BLOCK;
            const colHex = carPalette[i % carPalette.length];
            const charData = createCharacterMeshGroup(colHex, 1.0);
            entityGroup.add(charData.group);
            const isGang = (i % 6 === 0);
            peds.push({
                x: road + (Math.random() < 0.5 ? 9.2 : -9.2),
                z: 40 + Math.random() * (WORLD - 80),
                vx: 0,
                vz: (Math.random() < 0.5 ? 1 : -1) * (3.2 + Math.random() * 2.0),
                hp: isGang ? 3 : 2,
                phase: Math.random() * 6,
                isGang, fireCd: 1.5 + Math.random(),
                charData
            });
        }
    }

    // ========================================================================
    // SLIDING COLLISION PHYSICS (ZERO WALL STUCK BUGS!)
    // ========================================================================
    function resolveWorldCollisions(x, z, radius) {
        let rx = x, rz = z, hit = false, nx = 0, nz = 0;
        // Clamp to city bounds
        if (rx < 10) { rx = 10; hit = true; nx = 1; }
        if (rx > WORLD - 10) { rx = WORLD - 10; hit = true; nx = -1; }
        if (rz < 10) { rz = 10; hit = true; nz = 1; }
        if (rz > WORLD - 10) { rz = WORLD - 10; hit = true; nz = -1; }

        // Circle-vs-AABB closest-point collision with 2 solver iterations (smooth corners, zero snagging!)
        for (let iter = 0; iter < 2; iter++) {
            let iterHit = false;
            for (let i = 0; i < buildings.length; i++) {
                const b = buildings[i];
                const hw = b.w * 0.5, hd = b.d * 0.5;
                const minX = b.x - hw, maxX = b.x + hw;
                const minZ = b.z - hd, maxZ = b.z + hd;
                const cx = Math.max(minX, Math.min(maxX, rx));
                const cz = Math.max(minZ, Math.min(maxZ, rz));
                let dx = rx - cx, dz = rz - cz;
                const distSq = dx * dx + dz * dz;
                if (distSq < radius * radius) {
                    hit = true; iterHit = true;
                    if (distSq > 1e-6) {
                        const dist = Math.sqrt(distSq);
                        const ux = dx / dist, uz = dz / dist;
                        rx += ux * (radius - dist);
                        rz += uz * (radius - dist);
                        nx = ux; nz = uz;
                    } else {
                        const oxL = Math.abs(rx - minX), oxR = Math.abs(maxX - rx);
                        const ozT = Math.abs(rz - minZ), ozB = Math.abs(maxZ - rz);
                        const m = Math.min(oxL, oxR, ozT, ozB);
                        if (m === oxL) { rx = minX - radius; nx = -1; nz = 0; }
                        else if (m === oxR) { rx = maxX + radius; nx = 1; nz = 0; }
                        else if (m === ozT) { rz = minZ - radius; nx = 0; nz = -1; }
                        else { rz = maxZ + radius; nx = 0; nz = 1; }
                    }
                }
            }
            if (!iterHit) break;
        }
        return { x: rx, z: rz, hit, nx, nz };
    }

    function getVehiclePhysics(c) {
        const r = c.policeRole || c.role || 'supercar';
        // Right-hand rule (+Z forward, -X right): roll > 0 leans OUT to right on left turn (+steer)
        if (r === 'tank') return { mass: 5.5, accel: 34, brake: 60, rev: 18, grip: 7.8, driftGrip: 3.4, turn: 1.50, drag: 0.42, wheelR: 0.49, leanSign: 1, fpvY: 1.98, fpvZ: 0.25, radius: 2.15 };
        if (r === 'suv' || r === 'swat') return { mass: 2.2, accel: 44, brake: 84, rev: 22, grip: 9.4, driftGrip: 2.9, turn: 2.05, drag: 0.36, wheelR: 0.49, leanSign: 1, fpvY: 1.72, fpvZ: 0.08, radius: 2.0 };
        if (r === 'muscle') return { mass: 1.4, accel: 58, brake: 92, rev: 24, grip: 8.6, driftGrip: 2.2, turn: 2.30, drag: 0.34, wheelR: 0.43, leanSign: 1, fpvY: 1.28, fpvZ: -0.08, radius: 1.85 };
        if (r === 'bike') return { mass: 0.45, accel: 68, brake: 108, rev: 16, grip: 13.5, driftGrip: 4.0, turn: 3.05, drag: 0.32, wheelR: 0.42, leanSign: -1, fpvY: 1.58, fpvZ: 0.12, radius: 1.15 };
        if (c.isPolice) return { mass: 1.55, accel: 56, brake: 96, rev: 24, grip: 11.2, driftGrip: 2.8, turn: 2.45, drag: 0.34, wheelR: 0.43, leanSign: 1, fpvY: 1.32, fpvZ: -0.08, radius: 1.85 };
        return { mass: 1.2, accel: 62, brake: 100, rev: 25, grip: 11.8, driftGrip: 2.6, turn: 2.50, drag: 0.30, wheelR: 0.43, leanSign: 1, fpvY: 1.26, fpvZ: -0.08, radius: 1.85 };
    }

    // ========================================================================
    return {
        BLOCK, GRID, WORLD, HALF_WORLD,
        initThreeEngine, applyGraphicsQuality, buildCity,
        createCarMeshGroup, createCharacterMeshGroup, spawnEntities,
        resolveWorldCollisions, getVehiclePhysics,
        get renderer() { return renderer; }, set renderer(v) { renderer = v; },
        get scene() { return scene; }, set scene(v) { scene = v; },
        get camera() { return camera; }, set camera(v) { camera = v; },
        get sunLight() { return sunLight; }, set sunLight(v) { sunLight = v; },
        get hemiLight() { return hemiLight; }, set hemiLight(v) { hemiLight = v; },
        get playerSpotLight() { return playerSpotLight; }, set playerSpotLight(v) { playerSpotLight = v; },
        get fpvWeaponGroup() { return fpvWeaponGroup; }, set fpvWeaponGroup(v) { fpvWeaponGroup = v; },
        get fpvBarrel() { return fpvBarrel; }, set fpvBarrel(v) { fpvBarrel = v; },
        get fpvAccentMat() { return fpvAccentMat; }, set fpvAccentMat(v) { fpvAccentMat = v; },
        get fpvFlash() { return fpvFlash; }, set fpvFlash(v) { fpvFlash = v; },
        get fpvDashGroup() { return fpvDashGroup; }, set fpvDashGroup(v) { fpvDashGroup = v; },
        get fpvWheel() { return fpvWheel; }, set fpvWheel(v) { fpvWheel = v; },
        get fpvDashLedMat() { return fpvDashLedMat; }, set fpvDashLedMat(v) { fpvDashLedMat = v; },
        get worldGroup() { return worldGroup; }, set worldGroup(v) { worldGroup = v; },
        get entityGroup() { return entityGroup; }, set entityGroup(v) { entityGroup = v; },
        get missionBeaconMesh() { return missionBeaconMesh; }, set missionBeaconMesh(v) { missionBeaconMesh = v; },
        get playerChar() { return playerChar; }, set playerChar(v) { playerChar = v; },
        get chopper() { return chopper; }, set chopper(v) { chopper = v; },
        get buildings() { return buildings; }, set buildings(v) { buildings = v; },
        get ramps() { return ramps; }, set ramps(v) { ramps = v; },
        get barrels() { return barrels; }, set barrels(v) { barrels = v; },
        get repairPickups() { return repairPickups; }, set repairPickups(v) { repairPickups = v; },
        get garages() { return garages; }, set garages(v) { garages = v; },
        get gpsArrows() { return gpsArrows; }, set gpsArrows(v) { gpsArrows = v; },
        get cars() { return cars; }, set cars(v) { cars = v; },
        get peds() { return peds; }, set peds(v) { peds = v; },
        get bullets() { return bullets; }, set bullets(v) { bullets = v; },
        get particles() { return particles; }, set particles(v) { particles = v; },
        get pickups() { return pickups; }, set pickups(v) { pickups = v; },
        get skidmarks() { return skidmarks; }, set skidmarks(v) { skidmarks = v; }
    };
};
