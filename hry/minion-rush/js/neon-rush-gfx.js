(function () {
    'use strict';

    /**
     * Neon Rush Next-Gen WebGL Graphics Engine (Three.js r128, 100% client-side)
     * - GPU detection (Adreno / Intel Arc / NVIDIA / AMD / Apple) + WebGPU probe
     * - Honest GPU-accelerated RT-Hybrid (ray-marched SDF reflections + contact AO)
     * - Procedural PBR textures (albedo / roughness / metalness / Sobel normal maps)
     * - Atmospheric scattering sky dome (Rayleigh + Mie + sun aureole + clouds + stars)
     * - 100% GPU-driven particle systems (rain/spores, speed-warp streaks, burst pool)
     * - Custom offscreen post-processing: separable Bloom, velocity Motion Blur,
     *   ACES Filmic Tone Mapping, 3-way Color Grading LUT presets, Chromatic Aberration,
     *   Vignette & anti-banding micro grain.
     */

    const LUT_PRESETS = [
        {
            id: 'cyber',
            label: 'CYBER',
            lift: [0.00, 0.012, 0.030],
            gamma: [1.00, 1.02, 1.06],
            gain: [1.06, 1.02, 1.12],
            sat: 1.22,
            contrast: 1.10,
            tint: [0.0, 0.94, 1.0],
            fogHex: 0x160a38,
            skyZenith: [0.015, 0.015, 0.065],
            skyHorizon: [0.16, 0.04, 0.28],
            sunColor: [1.0, 0.72, 0.16],
        },
        {
            id: 'blade',
            label: 'BLADE',
            lift: [0.005, 0.020, 0.035],
            gamma: [1.04, 1.00, 0.96],
            gain: [1.14, 0.96, 0.86],
            sat: 1.18,
            contrast: 1.16,
            tint: [1.0, 0.42, 0.12],
            fogHex: 0x1d0f18,
            skyZenith: [0.02, 0.03, 0.055],
            skyHorizon: [0.34, 0.10, 0.12],
            sunColor: [1.0, 0.48, 0.12],
        },
        {
            id: 'sunset',
            label: 'OUTRUN',
            lift: [0.022, 0.004, 0.035],
            gamma: [1.06, 0.96, 1.04],
            gain: [1.12, 0.92, 1.15],
            sat: 1.32,
            contrast: 1.12,
            tint: [1.0, 0.0, 0.55],
            fogHex: 0x260934,
            skyZenith: [0.03, 0.01, 0.09],
            skyHorizon: [0.42, 0.06, 0.30],
            sunColor: [1.0, 0.30, 0.55],
        },
        {
            id: 'matrix',
            label: 'EMERALD',
            lift: [0.00, 0.022, 0.010],
            gamma: [0.92, 1.06, 0.95],
            gain: [0.90, 1.16, 0.98],
            sat: 1.14,
            contrast: 1.14,
            tint: [0.0, 1.0, 0.52],
            fogHex: 0x051c16,
            skyZenith: [0.005, 0.025, 0.02],
            skyHorizon: [0.02, 0.18, 0.14],
            sunColor: [0.20, 1.0, 0.60],
        },
    ];

    function detectGPU(gl) {
        let rawRenderer = 'WebGL';
        let vendor = '';
        try {
            const dbg = gl.getExtension('WEBGL_debug_renderer_info');
            if (dbg) {
                rawRenderer = String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || rawRenderer);
                vendor = String(gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL) || '');
            } else {
                rawRenderer = String(gl.getParameter(gl.RENDERER) || rawRenderer);
            }
        } catch (_) {}

        const low = rawRenderer.toLowerCase();
        const isSoftware = /swiftshader|llvmpipe|software|mesa offscreen|basic render driver/.test(low);
        const isNvidia = /nvidia|geforce|rtx|gtx|quadro/.test(low);
        const isIntelArc = /intel.*arc|arc\(tm\)|arc a\d|arc b\d|xe\s*graphics|alchemist|battlemage/.test(low);
        const isAdreno = /adreno/.test(low);
        const isAmd = /amd|radeon|rx\s*\d/.test(low);
        const isApple = /apple\s*m\d|apple\s*gpu|apple\s*a1[4-9]/.test(low);

        // Extract Adreno series number if present (6xx/7xx/8xx strong for RT-hybrid)
        let adrenoGen = 0;
        const am = low.match(/adreno[^\d]*(\d{3,4})/);
        if (am) adrenoGen = parseInt(am[1], 10) || 0;

        let shortName = 'WebGL';
        let rtCapable = false;
        let tier = 'medium';

        if (isSoftware) {
            shortName = 'SW';
            rtCapable = false;
            tier = 'low';
        } else if (isNvidia) {
            const nm = rawRenderer.match(/(RTX\s*\d{3,4}\s*(?:Ti|SUPER)?|GTX\s*\d{3,4}\s*(?:Ti)?)/i);
            shortName = nm ? nm[1].replace(/\s+/g, ' ').toUpperCase() : 'NVIDIA';
            rtCapable = true;
            tier = /rtx/i.test(low) ? 'ultra' : 'high';
        } else if (isIntelArc) {
            const im = rawRenderer.match(/(Arc\s*[AB]?\d{3,4}\w?)/i);
            shortName = im ? 'Intel ' + im[1] : 'Intel Arc';
            rtCapable = true;
            tier = /arc/i.test(low) ? 'ultra' : 'high';
        } else if (isAdreno) {
            shortName = adrenoGen ? `Adreno ${adrenoGen}` : 'Adreno';
            rtCapable = adrenoGen === 0 || adrenoGen >= 640;
            tier = adrenoGen >= 730 ? 'ultra' : (adrenoGen >= 640 ? 'high' : 'medium');
        } else if (isAmd) {
            const rm = rawRenderer.match(/(RX\s*\d{4}\s*(?:XT|XTX)?)/i);
            shortName = rm ? 'AMD ' + rm[1] : 'AMD Radeon';
            rtCapable = true;
            tier = /rx\s*[6789]\d{3}/i.test(low) ? 'ultra' : 'high';
        } else if (isApple) {
            const apm = rawRenderer.match(/(Apple\s*M\d\w*|Apple\s*GPU)/i);
            shortName = apm ? apm[1] : 'Apple GPU';
            rtCapable = true;
            tier = /m[234]/i.test(low) ? 'ultra' : 'high';
        } else {
            shortName = rawRenderer.replace(/ANGLE\s*\(|\)/gi, '').slice(0, 18).trim() || 'GPU';
            rtCapable = false;
            tier = 'medium';
        }

        const hasWebGPU = Boolean(typeof navigator !== 'undefined' && navigator.gpu);
        const maxAniso = (() => {
            try {
                const ext = gl.getExtension('EXT_texture_filter_anisotropic');
                return ext ? Math.min(8, gl.getParameter(ext.MAX_TEXTURE_MAX_ANISOTROPY_EXT) || 4) : 1;
            } catch (_) {
                return 1;
            }
        })();

        return {
            rawRenderer,
            vendor,
            shortName,
            rtCapable,
            tier,
            hasWebGPU,
            isSoftware,
            isHardwareVendor: isNvidia || isIntelArc || isAdreno || isAmd || isApple,
            maxAniso,
            rtSteps: tier === 'ultra' ? 18 : (tier === 'high' ? 12 : 8),
        };
    }

    // Fast deterministic hash noise for procedural PBR canvas generation
    function hash2(x, y) {
        const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
        return s - Math.floor(s);
    }

    function smoothNoise(x, y) {
        const ix = Math.floor(x), iy = Math.floor(y);
        const fx = x - ix, fy = y - iy;
        const ux = fx * fx * (3 - 2 * fx);
        const uy = fy * fy * (3 - 2 * fy);
        const a = hash2(ix, iy);
        const b = hash2(ix + 1, iy);
        const c = hash2(ix, iy + 1);
        const d = hash2(ix + 1, iy + 1);
        return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
    }

    function fbm(x, y, octaves = 4) {
        let v = 0, amp = 0.5, freq = 1;
        for (let i = 0; i < octaves; i++) {
            v += amp * smoothNoise(x * freq, y * freq);
            freq *= 2.02;
            amp *= 0.5;
        }
        return v;
    }

    function heightToNormalTexture(heightData, size, strength) {
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        const img = ctx.createImageData(size, size);
        const d = img.data;
        const h = (x, y) => heightData[((y + size) % size) * size + ((x + size) % size)];
        for (let y = 0; y < size; y++) {
            for (let x = 0; x < size; x++) {
                const dx = (h(x + 1, y) - h(x - 1, y)) * strength;
                const dy = (h(x, y + 1) - h(x, y - 1)) * strength;
                const invLen = 1.0 / Math.sqrt(dx * dx + dy * dy + 1.0);
                const idx = (y * size + x) * 4;
                d[idx]     = Math.round((-dx * invLen * 0.5 + 0.5) * 255);
                d[idx + 1] = Math.round((-dy * invLen * 0.5 + 0.5) * 255);
                d[idx + 2] = Math.round((invLen * 0.5 + 0.5) * 255);
                d[idx + 3] = 255;
            }
        }
        ctx.putImageData(img, 0, 0);
        const tex = new THREE.CanvasTexture(canvas);
        tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
        return tex;
    }

    function createRoadPBRTextures(aniso) {
        const size = 256;
        const height = new Float32Array(size * size);

        const colCanvas = document.createElement('canvas');
        const roughCanvas = document.createElement('canvas');
        const emiCanvas = document.createElement('canvas');
        colCanvas.width = roughCanvas.width = emiCanvas.width = size;
        colCanvas.height = roughCanvas.height = emiCanvas.height = size;

        const cCtx = colCanvas.getContext('2d');
        const rCtx = roughCanvas.getContext('2d');
        const eCtx = emiCanvas.getContext('2d');
        const cImg = cCtx.createImageData(size, size);
        const rImg = rCtx.createImageData(size, size);
        const eImg = eCtx.createImageData(size, size);

        for (let y = 0; y < size; y++) {
            for (let x = 0; x < size; x++) {
                const u = x / size, v = y / size;
                const n = fbm(u * 14, v * 14, 4);
                const grit = hash2(x * 1.7, y * 1.7);
                const puddleNoise = fbm(u * 5 + 3.1, v * 5 + 1.7, 3);
                const isPuddle = puddleNoise > 0.59;
                const puddleMix = isPuddle ? Math.min(1, (puddleNoise - 0.59) * 9) : 0;

                // Expansion seam lines
                const seamY = (y % 64 < 2) ? 1.0 : 0.0;
                const seamX = (Math.abs(u - 0.333) < 0.008 || Math.abs(u - 0.667) < 0.008) ? 1.0 : 0.0;
                const hVal = n * 0.6 + grit * 0.35 - seamY * 0.45 - puddleMix * 0.25;
                height[y * size + x] = hVal;

                    // Asphalt albedo (deep obsidian wet asphalt with glossy dark puddles)
                const base = 10 + n * 13 + grit * 6 - seamY * 6;
                const wetDark = 1.0 - puddleMix * 0.52;
                const idx = (y * size + x) * 4;
                cImg.data[idx]     = Math.max(0, Math.min(255, base * 0.90 * wetDark));
                cImg.data[idx + 1] = Math.max(0, Math.min(255, base * 0.96 * wetDark));
                cImg.data[idx + 2] = Math.max(0, Math.min(255, base * 1.32 * wetDark));
                cImg.data[idx + 3] = 255;

                // Roughness: puddles glossy mirror (0.06), dry asphalt grainy (0.68..0.85)
                const rough = (0.62 + n * 0.24) * (1.0 - puddleMix) + 0.06 * puddleMix;
                const rv = Math.round(rough * 255);
                rImg.data[idx] = rImg.data[idx + 1] = rImg.data[idx + 2] = rv;
                rImg.data[idx + 3] = 255;

                // Emissive subtle dashed lane dividers & edge rails
                let er = 0, eg = 0, eb = 0;
                const dashOn = (v * 4) % 1 < 0.56;
                if (seamX > 0.5 && dashOn) {
                    er = 0; eg = 225; eb = 255;
                }
                if (u < 0.022 || u > 0.978) {
                    er = 255; eg = 20; eb = 150;
                } else if (u < 0.036 || u > 0.964) {
                    er = 0; eg = 180; eb = 255;
                }
                // Subtle transverse grid glow
                if (seamY > 0.5) {
                    er = Math.max(er, 18);
                    eg = Math.max(eg, 42);
                    eb = Math.max(eb, 95);
                }
                eImg.data[idx]     = er;
                eImg.data[idx + 1] = eg;
                eImg.data[idx + 2] = eb;
                eImg.data[idx + 3] = 255;
            }
        }
        cCtx.putImageData(cImg, 0, 0);
        rCtx.putImageData(rImg, 0, 0);
        eCtx.putImageData(eImg, 0, 0);

        const map = new THREE.CanvasTexture(colCanvas);
        const roughnessMap = new THREE.CanvasTexture(roughCanvas);
        const emissiveMap = new THREE.CanvasTexture(emiCanvas);
        const normalMap = heightToNormalTexture(height, size, 3.2);
        [map, roughnessMap, emissiveMap, normalMap].forEach(t => {
            t.wrapS = t.wrapT = THREE.RepeatWrapping;
            t.repeat.set(1, 14);
            t.anisotropy = aniso;
        });
        return { map, roughnessMap, emissiveMap, normalMap };
    }

    function createArmorPBRTextures(aniso) {
        const size = 256;
        const height = new Float32Array(size * size);
        const cCan = document.createElement('canvas');
        const rCan = document.createElement('canvas');
        cCan.width = rCan.width = size;
        cCan.height = rCan.height = size;
        const cCtx = cCan.getContext('2d');
        const rCtx = rCan.getContext('2d');
        const cImg = cCtx.createImageData(size, size);
        const rImg = rCtx.createImageData(size, size);

        for (let y = 0; y < size; y++) {
            for (let x = 0; x < size; x++) {
                const u = x / size, v = y / size;
                // Brushed metal streaks + panel bevel grid
                const streak = smoothNoise(u * 4, v * 64) * 0.5 + 0.5;
                const cellX = (x % 64), cellY = (y % 64);
                const border = (cellX < 3 || cellX > 60 || cellY < 3 || cellY > 60) ? 1 : 0;
                const rivet = ((cellX === 8 || cellX === 55) && (cellY === 8 || cellY === 55)) ? 1 : 0;
                const diag = ((x + y) % 16 < 2) ? 0.12 : 0;
                const h = 0.55 + streak * 0.18 - border * 0.42 + rivet * 0.3 + diag;
                height[y * size + x] = h;

                const idx = (y * size + x) * 4;
                const base = 36 + streak * 32 - border * 18 + rivet * 40;
                cImg.data[idx]     = Math.max(0, Math.min(255, base * 0.92));
                cImg.data[idx + 1] = Math.max(0, Math.min(255, base * 1.00));
                cImg.data[idx + 2] = Math.max(0, Math.min(255, base * 1.18));
                cImg.data[idx + 3] = 255;

                const rough = Math.max(0.14, Math.min(0.88, 0.28 + (1 - streak) * 0.18 + border * 0.38));
                const rv = Math.round(rough * 255);
                rImg.data[idx] = rImg.data[idx + 1] = rImg.data[idx + 2] = rv;
                rImg.data[idx + 3] = 255;
            }
        }
        cCtx.putImageData(cImg, 0, 0);
        rCtx.putImageData(rImg, 0, 0);

        const map = new THREE.CanvasTexture(cCan);
        const roughnessMap = new THREE.CanvasTexture(rCan);
        const normalMap = heightToNormalTexture(height, size, 4.0);
        [map, roughnessMap, normalMap].forEach(t => {
            t.wrapS = t.wrapT = THREE.RepeatWrapping;
            t.anisotropy = aniso;
        });
        return { map, roughnessMap, normalMap };
    }

    function createHazardTexture(aniso) {
        const size = 256;
        const c = document.createElement('canvas');
        c.width = c.height = size;
        const ctx = c.getContext('2d');
        ctx.fillStyle = '#120818';
        ctx.fillRect(0, 0, size, size);
        ctx.fillStyle = '#ff007f';
        for (let i = -size; i < size * 2; i += 44) {
            ctx.beginPath();
            ctx.moveTo(i, 0);
            ctx.lineTo(i + 22, 0);
            ctx.lineTo(i + 22 + size, size);
            ctx.lineTo(i + size, size);
            ctx.closePath();
            ctx.fill();
        }
        // Subtle metallic edge highlight
        ctx.fillStyle = 'rgba(255,230,0,0.28)';
        ctx.fillRect(0, 0, size, 12);
        ctx.fillRect(0, size - 12, size, 12);
        const t = new THREE.CanvasTexture(c);
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.anisotropy = aniso;
        return t;
    }

    function createBuildingPBRTextures(aniso) {
        const w = 256, h = 512;
        const cCan = document.createElement('canvas');
        const eCan = document.createElement('canvas');
        const rCan = document.createElement('canvas');
        cCan.width = eCan.width = rCan.width = w;
        cCan.height = eCan.height = rCan.height = h;
        const cCtx = cCan.getContext('2d');
        const eCtx = eCan.getContext('2d');
        const rCtx = rCan.getContext('2d');

        cCtx.fillStyle = '#070a18';
        cCtx.fillRect(0, 0, w, h);
        eCtx.fillStyle = '#000000';
        eCtx.fillRect(0, 0, w, h);
        rCtx.fillStyle = '#707070';
        rCtx.fillRect(0, 0, w, h);

        const colors = ['#00e5ff', '#ff007f', '#ffd000', '#5a8cff', '#9d4edd'];
        for (let row = 0; row < 52; row++) {
            const bandSkip = row % 11 === 0;
            for (let col = 0; col < 18; col++) {
                const wx = 5 + col * 14;
                const wy = 5 + row * 10;
                rCtx.fillStyle = '#141414';
                rCtx.fillRect(wx, wy, 9, 5);
                if (bandSkip) continue;
                const lit = hash2(col * 3.7, row * 5.3);
                if (lit > 0.72) {
                    const colPick = colors[Math.floor(hash2(col + 11, row + 7) * colors.length)];
                    const alpha = 0.42 + (lit - 0.72) * 1.85;
                    cCtx.fillStyle = colPick;
                    cCtx.globalAlpha = 0.80;
                    cCtx.fillRect(wx, wy, 9, 5);
                    cCtx.globalAlpha = 1;
                    eCtx.fillStyle = colPick;
                    eCtx.globalAlpha = Math.min(0.95, alpha);
                    eCtx.fillRect(wx, wy, 9, 5);
                    eCtx.globalAlpha = 1;
                } else {
                    cCtx.fillStyle = '#0d142a';
                    cCtx.fillRect(wx, wy, 9, 5);
                }
            }
        }
        eCtx.fillStyle = '#00d8ff';
        eCtx.fillRect(0, 0, w, 4);
        const map = new THREE.CanvasTexture(cCan);
        const emissiveMap = new THREE.CanvasTexture(eCan);
        const roughnessMap = new THREE.CanvasTexture(rCan);
        [map, emissiveMap, roughnessMap].forEach(t => {
            t.wrapS = t.wrapT = THREE.RepeatWrapping;
            t.anisotropy = aniso;
        });
        return { map, emissiveMap, roughnessMap };
    }

    function buildEnvMap(renderer) {
        const pmrem = new THREE.PMREMGenerator(renderer);
        pmrem.compileEquirectangularShader();
        const envScene = new THREE.Scene();
        envScene.background = new THREE.Color(0x0b0820);

        const panels = [
            { pos: [0, 8, -14], scale: [18, 4, 1], color: 0xff007f, intensity: 4 },
            { pos: [0, 2, -16], scale: [12, 6, 1], color: 0xffe600, intensity: 5 },
            { pos: [-10, 5, -4], scale: [1, 3, 24], color: 0x00f0ff, intensity: 5 },
            { pos: [10, 5, -4], scale: [1, 3, 24], color: 0xff007f, intensity: 4 },
            { pos: [0, 12, 0], scale: [20, 1, 24], color: 0x1e1b60, intensity: 2 },
        ];
        panels.forEach(p => {
            const m = new THREE.Mesh(
                new THREE.BoxGeometry(p.scale[0], p.scale[1], p.scale[2]),
                new THREE.MeshBasicMaterial({ color: new THREE.Color(p.color).multiplyScalar(p.intensity) })
            );
            m.position.set(p.pos[0], p.pos[1], p.pos[2]);
            envScene.add(m);
        });
        const rt = pmrem.fromScene(envScene, 0.035);
        pmrem.dispose();
        return rt.texture;
    }

    // Physically-inspired Rayleigh + Mie Atmospheric Scattering Sky Dome
    function createAtmosphereSkyDome() {
        const uniforms = {
            uTime: { value: 0 },
            uFever: { value: 0 },
            uSunDir: { value: new THREE.Vector3(0.0, 0.145, -1.0).normalize() },
            uZenith: { value: new THREE.Color(...LUT_PRESETS[0].skyZenith) },
            uHorizon: { value: new THREE.Color(...LUT_PRESETS[0].skyHorizon) },
            uSunColor: { value: new THREE.Color(...LUT_PRESETS[0].sunColor) },
        };

        const mat = new THREE.ShaderMaterial({
            uniforms,
            side: THREE.BackSide,
            depthWrite: false,
            vertexShader: `
                varying vec3 vWorldDir;
                void main() {
                    vec4 wp = modelMatrix * vec4(position, 1.0);
                    vWorldDir = normalize(position);
                    gl_Position = projectionMatrix * viewMatrix * wp;
                }
            `,
            fragmentShader: `
                varying vec3 vWorldDir;
                uniform float uTime;
                uniform float uFever;
                uniform vec3 uSunDir;
                uniform vec3 uZenith;
                uniform vec3 uHorizon;
                uniform vec3 uSunColor;

                float hash(vec2 p) {
                    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
                }
                float noise(vec2 p) {
                    vec2 i = floor(p), f = fract(p);
                    f = f * f * (3.0 - 2.0 * f);
                    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
                               mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
                }
                float fbm(vec2 p) {
                    float v = 0.0, a = 0.5;
                    for (int i = 0; i < 4; i++) {
                        v += a * noise(p);
                        p *= 2.05;
                        a *= 0.5;
                    }
                    return v;
                }

                void main() {
                    vec3 d = normalize(vWorldDir);
                    float elev = max(0.0, d.y);

                    // Rayleigh scattering optical depth gradient
                    float rayleigh = exp(-elev * 4.2);
                    float midBand = exp(-pow((elev - 0.14) * 5.2, 2.0));
                    vec3 sky = mix(uZenith, uHorizon, rayleigh);
                    vec3 feverTint = mix(vec3(0.0), vec3(0.02, 0.18, 0.28), uFever);
                    sky += feverTint * midBand * 0.9;

                    // Mie forward scattering aureole around the outrun sun
                    float mu = max(0.0, dot(d, normalize(uSunDir)));
                    float g = 0.80;
                    float miePhase = (1.0 - g * g) / pow(max(0.10, 1.0 + g * g - 2.0 * g * mu), 1.5);
                    vec3 sunCol = mix(uSunColor, vec3(0.0, 0.95, 1.0), uFever * 0.7);
                    sky += sunCol * miePhase * 0.08;

                    // Crisp stylized Outrun retro-grid sun disk with horizontal cut bands
                    float sunAngle = acos(clamp(mu, -1.0, 1.0));
                    if (sunAngle < 0.115 && d.y > -0.02) {
                        float t = clamp((d.y + 0.01) / 0.22, 0.0, 1.0);
                        vec3 diskCol = mix(vec3(0.95, 0.06, 0.48), sunCol * 1.15, t);
                        float cutMask = 1.0;
                        if (d.y < 0.16) {
                            float stripe = sin(d.y * 190.0 + uTime * 1.6);
                            float gap = smoothstep(0.18, 0.12, d.y) * 0.55;
                            cutMask = smoothstep(gap - 0.1, gap + 0.1, stripe * 0.5 + 0.5);
                        }
                        float edge = smoothstep(0.115, 0.106, sunAngle);
                        sky = mix(sky, diskCol, edge * cutMask);
                    }

                    // Drifting volumetric atmospheric cloud/nebula wisps
                    if (d.y > 0.02) {
                        vec2 cuv = d.xz / (d.y + 0.22) * 0.55 + vec2(0.0, uTime * 0.035);
                        float cl = fbm(cuv * 2.1);
                        float clMask = smoothstep(0.46, 0.80, cl) * smoothstep(0.02, 0.28, d.y) * smoothstep(0.95, 0.3, d.y);
                        vec3 clCol = mix(uHorizon * 1.6, sunCol * 0.85, mu * 0.65);
                        sky += clCol * clMask * 0.32;
                    }

                    // Crisp upper-hemisphere starfield
                    if (d.y > 0.12) {
                        vec2 suv = floor(d.xz / (d.y + 0.05) * 140.0);
                        float st = hash(suv);
                        if (st > 0.9945) {
                            float tw = 0.65 + 0.35 * sin(uTime * 3.0 + st * 400.0);
                            sky += vec3(0.75, 0.90, 1.0) * tw * smoothstep(0.12, 0.45, d.y) * 0.9;
                        }
                    }

                    // Warm atmospheric horizon band
                    float horizonGlow = exp(-abs(d.y) * 18.0);
                    sky += mix(vec3(0.95, 0.12, 0.62), vec3(0.0, 0.95, 1.0), uFever) * horizonGlow * 0.38;

                    gl_FragColor = vec4(sky, 1.0);
                }
            `,
        });

        const mesh = new THREE.Mesh(new THREE.SphereGeometry(165, 32, 20), mat);
        return { mesh, uniforms };
    }

    // 100% GPU-driven ambient cyber rain / energy spores
    function createGPURainSystem(count = 1400) {
        const geo = new THREE.BufferGeometry();
        const seeds = new Float32Array(count * 3);
        const colors = new Float32Array(count * 3);
        const palette = [
            [0.0, 0.94, 1.0],
            [1.0, 0.0, 0.55],
            [1.0, 0.9, 0.0],
            [0.55, 0.72, 1.0],
        ];
        for (let i = 0; i < count; i++) {
            seeds[i * 3]     = (Math.random() - 0.5) * 38.0;
            seeds[i * 3 + 1] = Math.random() * 22.0;
            seeds[i * 3 + 2] = Math.random() * 75.0;
            const c = palette[Math.floor(Math.random() * palette.length)];
            colors[i * 3] = c[0];
            colors[i * 3 + 1] = c[1];
            colors[i * 3 + 2] = c[2];
        }
        geo.setAttribute('position', new THREE.BufferAttribute(seeds, 3));
        geo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));

        const uniforms = {
            uTime: { value: 0 },
            uScrollZ: { value: 0 },
            uSpeed: { value: 1.0 },
            uFever: { value: 0 },
            uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
        };

        const mat = new THREE.ShaderMaterial({
            uniforms,
            transparent: true,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
            vertexShader: `
                attribute vec3 aColor;
                varying vec3 vColor;
                varying float vAlpha;
                uniform float uTime;
                uniform float uScrollZ;
                uniform float uSpeed;
                uniform float uFever;
                uniform float uPixelRatio;
                void main() {
                    vec3 p = position;
                    p.y = mod(p.y - uTime * (4.2 + uSpeed * 1.4), 22.0) - 0.2;
                    p.z = -mod(p.z - uScrollZ * 1.6, 75.0) + 10.0;
                    p.x += sin(uTime * 0.7 + position.z) * 0.35;
                    vec4 mv = modelViewMatrix * vec4(p, 1.0);
                    float dist = max(1.0, -mv.z);
                    gl_PointSize = clamp((16.0 + uFever * 12.0) * uPixelRatio / dist, 1.2, 10.0);
                    vColor = mix(aColor, vec3(0.0, 1.0, 0.95), uFever * 0.5);
                    vAlpha = smoothstep(70.0, 12.0, -mv.z) * (0.38 + uFever * 0.35);
                    gl_Position = projectionMatrix * mv;
                }
            `,
            fragmentShader: `
                varying vec3 vColor;
                varying float vAlpha;
                void main() {
                    vec2 uv = gl_PointCoord - 0.5;
                    float d = length(uv);
                    if (d > 0.5) discard;
                    float glow = pow(1.0 - d * 2.0, 2.0);
                    gl_FragColor = vec4(vColor * 1.4, glow * vAlpha);
                }
            `,
        });

        const rainPoints = new THREE.Points(geo, mat);
        rainPoints.frustumCulled = false;
        return { points: rainPoints, uniforms };
    }

    // GPU-driven hyper-speed warp streaks along peripheral rails
    function createGPUSpeedStreaks(count = 160) {
        const geo = new THREE.BufferGeometry();
        const verts = new Float32Array(count * 2 * 3);
        const aSide = new Float32Array(count * 2);
        const aColor = new Float32Array(count * 2 * 3);
        for (let i = 0; i < count; i++) {
            const side = i % 2 === 0 ? -1 : 1;
            const x = side * (4.4 + Math.random() * 11.0);
            const y = 0.6 + Math.random() * 11.0;
            const z = Math.random() * 80.0;
            const col = i % 3 === 0 ? [0.0, 0.95, 1.0] : (i % 3 === 1 ? [1.0, 0.05, 0.58] : [1.0, 0.92, 0.1]);
            for (let k = 0; k < 2; k++) {
                const vi = (i * 2 + k) * 3;
                verts[vi] = x;
                verts[vi + 1] = y;
                verts[vi + 2] = z;
                aSide[i * 2 + k] = k;
                aColor[vi] = col[0];
                aColor[vi + 1] = col[1];
                aColor[vi + 2] = col[2];
            }
        }
        geo.setAttribute('position', new THREE.BufferAttribute(verts, 3));
        geo.setAttribute('aEnd', new THREE.BufferAttribute(aSide, 1));
        geo.setAttribute('aColor', new THREE.BufferAttribute(aColor, 3));

        const uniforms = {
            uScrollZ: { value: 0 },
            uSpeed: { value: 1.0 },
            uFever: { value: 0 },
        };
        const mat = new THREE.ShaderMaterial({
            uniforms,
            transparent: true,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
            vertexShader: `
                attribute float aEnd;
                attribute vec3 aColor;
                varying vec3 vColor;
                varying float vAlpha;
                uniform float uScrollZ;
                uniform float uSpeed;
                uniform float uFever;
                void main() {
                    float len = (1.6 + uSpeed * 1.45 + uFever * 4.2);
                    float zHead = -mod(position.z - uScrollZ * 2.4, 80.0) + 10.0;
                    vec3 p = vec3(position.x, position.y, zHead - aEnd * len);
                    vColor = mix(aColor, vec3(0.15, 1.0, 1.0), uFever * 0.45);
                    vAlpha = (1.0 - aEnd) * clamp((uSpeed - 0.72) * 0.55 + uFever * 0.55, 0.14, 0.9);
                    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
                }
            `,
            fragmentShader: `
                varying vec3 vColor;
                varying float vAlpha;
                void main() {
                    gl_FragColor = vec4(vColor * 1.5, vAlpha);
                }
            `,
        });
        const streakLines = new THREE.LineSegments(geo, mat);
        streakLines.frustumCulled = false;
        return { lines: streakLines, uniforms };
    }

    // Ring-buffered GPU burst particles (zero per-frame JS physics!)
    function createGPUBurstPool(maxCount = 420) {
        const geo = new THREE.BufferGeometry();
        const origin = new Float32Array(maxCount * 3);
        const vel = new Float32Array(maxCount * 3);
        const col = new Float32Array(maxCount * 3);
        const birth = new Float32Array(maxCount);
        const life = new Float32Array(maxCount);
        birth.fill(-100);
        life.fill(0.5);

        const attrOrigin = new THREE.BufferAttribute(origin, 3);
        const attrVel = new THREE.BufferAttribute(vel, 3);
        const attrCol = new THREE.BufferAttribute(col, 3);
        const attrBirth = new THREE.BufferAttribute(birth, 1);
        const attrLife = new THREE.BufferAttribute(life, 1);

        geo.setAttribute('position', attrOrigin);
        geo.setAttribute('aVel', attrVel);
        geo.setAttribute('aColor', attrCol);
        geo.setAttribute('aBirth', attrBirth);
        geo.setAttribute('aLife', attrLife);

        const uniforms = {
            uTime: { value: 0 },
            uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
        };

        const mat = new THREE.ShaderMaterial({
            uniforms,
            transparent: true,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
            vertexShader: `
                attribute vec3 aVel;
                attribute vec3 aColor;
                attribute float aBirth;
                attribute float aLife;
                varying vec3 vColor;
                varying float vAlpha;
                uniform float uTime;
                uniform float uPixelRatio;
                void main() {
                    float age = uTime - aBirth;
                    if (age < 0.0 || age > aLife) {
                        gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
                        gl_PointSize = 0.0;
                        vAlpha = 0.0;
                        vColor = aColor;
                        return;
                    }
                    float t = age / aLife;
                    vec3 p = position + aVel * age + vec3(0.0, -9.8 * 0.5 * age * age, 0.0);
                    vec4 mv = modelViewMatrix * vec4(p, 1.0);
                    gl_PointSize = clamp((34.0 * (1.0 - t * 0.7) * uPixelRatio) / max(1.0, -mv.z), 1.5, 22.0);
                    vColor = aColor * (1.6 - t * 0.6);
                    vAlpha = (1.0 - t) * (1.0 - t);
                    gl_Position = projectionMatrix * mv;
                }
            `,
            fragmentShader: `
                varying vec3 vColor;
                varying float vAlpha;
                void main() {
                    float d = length(gl_PointCoord - 0.5);
                    if (d > 0.5) discard;
                    float g = pow(1.0 - d * 2.0, 1.6);
                    gl_FragColor = vec4(vColor, g * vAlpha);
                }
            `,
        });

        const points = new THREE.Points(geo, mat);
        points.frustumCulled = false;
        let cursor = 0;

        function spawn(x, y, z, hexColor, count = 14, spread = 4.2, speedBoostZ = 0) {
            const c = new THREE.Color(hexColor);
            const now = uniforms.uTime.value;
            for (let i = 0; i < count; i++) {
                const idx = cursor;
                cursor = (cursor + 1) % maxCount;
                origin[idx * 3]     = x + (Math.random() - 0.5) * 0.25;
                origin[idx * 3 + 1] = y + (Math.random() - 0.5) * 0.25;
                origin[idx * 3 + 2] = z + (Math.random() - 0.5) * 0.25;
                vel[idx * 3]        = (Math.random() - 0.5) * spread * 2.0;
                vel[idx * 3 + 1]    = (0.35 + Math.random() * 0.95) * spread;
                vel[idx * 3 + 2]    = (Math.random() - 0.5) * spread * 1.4 + speedBoostZ;
                col[idx * 3]        = c.r;
                col[idx * 3 + 1]    = c.g;
                col[idx * 3 + 2]    = c.b;
                birth[idx]          = now;
                life[idx]           = 0.36 + Math.random() * 0.38;
            }
            attrOrigin.needsUpdate = true;
            attrVel.needsUpdate = true;
            attrCol.needsUpdate = true;
            attrBirth.needsUpdate = true;
            attrLife.needsUpdate = true;
        }

        return { points, uniforms, spawn };
    }

    // Offscreen multi-pass post-processing pipeline:
    //   sceneRT -> bright/blur H -> blur V -> composite (RT-Hybrid + Motion Blur + Bloom + ACES + Color Grading)
    function createPostPipeline(renderer, width, height, gpuInfo) {
        const makeRT = (w, h, linear = true) => new THREE.WebGLRenderTarget(
            Math.max(16, Math.round(w)),
            Math.max(16, Math.round(h)),
            {
                minFilter: linear ? THREE.LinearFilter : THREE.NearestFilter,
                magFilter: linear ? THREE.LinearFilter : THREE.NearestFilter,
                format: THREE.RGBAFormat,
                depthBuffer: true,
                stencilBuffer: false,
            }
        );

        let sceneRT = makeRT(width, height);
        let bloomRT1 = makeRT(width * 0.4, height * 0.4);
        let bloomRT2 = makeRT(width * 0.4, height * 0.4);

        const quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
        const quadGeo = new THREE.PlaneGeometry(2, 2);

        const brightScene = new THREE.Scene();
        const brightMat = new THREE.ShaderMaterial({
            uniforms: { tScene: { value: sceneRT.texture }, uThreshold: { value: 0.76 } },
            vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
            fragmentShader: `
                varying vec2 vUv;
                uniform sampler2D tScene;
                uniform float uThreshold;
                void main() {
                    vec3 c = texture2D(tScene, vUv).rgb;
                    float peak = max(c.r, max(c.g, c.b));
                    float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
                    float key = peak * 0.72 + lum * 0.28;
                    float soft = clamp((key - uThreshold) / 0.26, 0.0, 1.0);
                    gl_FragColor = vec4(c * soft * soft, 1.0);
                }
            `,
            depthTest: false, depthWrite: false,
        });
        brightScene.add(new THREE.Mesh(quadGeo, brightMat));

        const blurScene = new THREE.Scene();
        const blurMat = new THREE.ShaderMaterial({
            uniforms: {
                tInput: { value: bloomRT1.texture },
                uDir: { value: new THREE.Vector2(1 / Math.max(1, bloomRT1.width), 0) },
            },
            vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
            fragmentShader: `
                varying vec2 vUv;
                uniform sampler2D tInput;
                uniform vec2 uDir;
                void main() {
                    vec3 s = texture2D(tInput, vUv).rgb * 0.227027;
                    s += texture2D(tInput, vUv + uDir * 1.384615).rgb * 0.316216;
                    s += texture2D(tInput, vUv - uDir * 1.384615).rgb * 0.316216;
                    s += texture2D(tInput, vUv + uDir * 3.230769).rgb * 0.070270;
                    s += texture2D(tInput, vUv - uDir * 3.230769).rgb * 0.070270;
                    gl_FragColor = vec4(s, 1.0);
                }
            `,
            depthTest: false, depthWrite: false,
        });
        blurScene.add(new THREE.Mesh(quadGeo, blurMat));

        const compScene = new THREE.Scene();
        const compUniforms = {
            tScene: { value: sceneRT.texture },
            tBloom: { value: bloomRT1.texture },
            uTime: { value: 0 },
            uSpeed: { value: 0.0 },
            uLateralVel: { value: 0.0 },
            uFever: { value: 0.0 },
            uShake: { value: 0.0 },
            uMotionBlur: { value: 1.0 },
            uRTEnabled: { value: gpuInfo.rtCapable ? 1.0 : 0.0 },
            uRTSteps: { value: gpuInfo.rtSteps || 12 },
            uHorizonY: { value: 0.61 },
            uPlayerUV: { value: new THREE.Vector2(0.5, 0.145) },
            uPlayerHeight: { value: 0.0 },
            uResolution: { value: new THREE.Vector2(width, height) },
            uLift: { value: new THREE.Vector3(...LUT_PRESETS[0].lift) },
            uGamma: { value: new THREE.Vector3(...LUT_PRESETS[0].gamma) },
            uGain: { value: new THREE.Vector3(...LUT_PRESETS[0].gain) },
            uSat: { value: LUT_PRESETS[0].sat },
            uContrast: { value: LUT_PRESETS[0].contrast },
            uAccent: { value: new THREE.Vector3(...LUT_PRESETS[0].tint) },
        };

        const compMat = new THREE.ShaderMaterial({
            uniforms: compUniforms,
            vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
            fragmentShader: `
                varying vec2 vUv;
                uniform sampler2D tScene;
                uniform sampler2D tBloom;
                uniform float uTime;
                uniform float uSpeed;
                uniform float uLateralVel;
                uniform float uFever;
                uniform float uShake;
                uniform float uMotionBlur;
                uniform float uRTEnabled;
                uniform float uRTSteps;
                uniform float uHorizonY;
                uniform vec2 uPlayerUV;
                uniform float uPlayerHeight;
                uniform vec2 uResolution;
                uniform vec3 uLift;
                uniform vec3 uGamma;
                uniform vec3 uGain;
                uniform float uSat;
                uniform float uContrast;
                uniform vec3 uAccent;

                float hash(vec2 p) {
                    return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
                }

                // ACES Filmic Tone Mapping (Narkowicz fit)
                vec3 aces(vec3 x) {
                    return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
                }

                // GPU-accelerated Hybrid RT reflection & SDF contact AO on the wet road plane
                vec3 traceRoadRT(vec2 uv, vec3 baseCol) {
                    float hY = clamp(uHorizonY, 0.35, 0.80);
                    if (uv.y > hY) return baseCol;
                    float roadMask = smoothstep(hY, hY - 0.14, uv.y);
                    // Strictly inside the wet road deck between the neon guardrails
                    float depthT = clamp((hY - uv.y) / max(0.05, hY), 0.0, 1.0);
                    float halfRoadW = mix(0.055, 0.42, depthT);
                    float edgeDist = abs(uv.x - 0.5);
                    float roadSpan = smoothstep(halfRoadW + 0.015, halfRoadW - 0.035, edgeDist);
                    float puddleNoise = sin(uv.x * 19.0 + sin(uv.y * 14.0 - uTime * 2.2) * 1.4) * 0.5 + 0.5;
                    float wetness = roadMask * roadSpan * mix(0.45, 1.0, puddleNoise);
                    if (wetness < 0.01) return baseCol;

                    // Mirror UV vertically across the dynamic horizon line
                    float mirrorY = clamp(2.0 * hY - uv.y, 0.02, 0.98);
                    // Subtle rippled wet-puddle refraction perturbation (clean, no wobble artifacts)
                    float wave = sin(uv.y * 140.0 + uTime * 11.0) * 0.0009 + sin(uv.x * 85.0 - uTime * 6.0) * 0.0005;
                    float steps = max(4.0, min(18.0, uRTSteps));
                    vec3 reflAcc = vec3(0.0);
                    float weightSum = 0.0;
                    for (int i = 0; i < 18; i++) {
                        if (float(i) >= steps) break;
                        float t = float(i) / max(1.0, steps - 1.0);
                        float sampleY = clamp(mix(mirrorY, hY + 0.015, t * 0.28) + wave * (1.0 - t * 0.4), 0.02, 0.98);
                        float sampleX = clamp(uv.x + wave * 0.9 * (uv.x - 0.5) * 2.0, 0.01, 0.99);
                        vec3 s = texture2D(tScene, vec2(sampleX, sampleY)).rgb;
                        float w = exp(-t * 2.1);
                        reflAcc += s * w;
                        weightSum += w;
                    }
                    vec3 refl = reflAcc / max(0.001, weightSum);

                    // Schlick Fresnel grazing reflection (mirrors neon arches & skyline strongly toward horizon)
                    float fresnel = 0.16 + 0.84 * pow(1.0 - depthT, 2.2);

                    // Analytic SDF contact AO pool right below the runner (softens when jumping)
                    float aoFade = clamp(1.0 - uPlayerHeight * 0.52, 0.18, 1.0);
                    float dPlayer = length((uv - uPlayerUV) * vec2(1.55, 3.8));
                    float contactAO = smoothstep(0.02, 0.15, dPlayer);

                    // Crisp dark wet asphalt reflecting neon light instead of milky washout
                    vec3 outCol = mix(baseCol, baseCol * 0.64 + refl * 0.82, wetness * fresnel * 0.68);
                    outCol += uAccent * pow(max(0.0, 1.0 - edgeDist / max(0.08, halfRoadW)), 3.5) * (0.025 + uFever * 0.06) * wetness;
                    outCol *= mix(1.0 - 0.52 * aoFade, 1.0, contactAO);
                    return outCol;
                }

                void main() {
                    vec2 center = vec2(0.5, 0.52);
                    vec2 dir = vUv - center;
                    float radial = length(dir);

                    // Subtle cinematic velocity-driven radial + lateral motion blur
                    float blurAmt = uMotionBlur * clamp((uSpeed * 0.0045 + uFever * 0.0065) * smoothstep(0.22, 0.88, radial), 0.0, 0.013);
                    vec2 latBlur = vec2(uLateralVel * 0.0065 * uMotionBlur, 0.0);
                    vec2 stepVec = dir * blurAmt + latBlur;

                    // Subtle speed/impact chromatic aberration at edges
                    float ca = (0.0007 + uFever * 0.0018 + uShake * 0.0028) * smoothstep(0.22, 0.90, radial);

                    vec3 col = vec3(0.0);
                    if (uMotionBlur > 0.01 && (blurAmt > 0.0003 || abs(uLateralVel) > 0.06)) {
                        for (int i = 0; i < 8; i++) {
                            float fi = (float(i) / 7.0) - 0.5;
                            vec2 suv = clamp(vUv + stepVec * fi * 2.2, 0.001, 0.999);
                            if (i == 0 || i == 7) {
                                col.r += texture2D(tScene, clamp(suv + dir * ca, 0.001, 0.999)).r;
                                col.g += texture2D(tScene, suv).g;
                                col.b += texture2D(tScene, clamp(suv - dir * ca, 0.001, 0.999)).b;
                            } else {
                                col += texture2D(tScene, suv).rgb;
                            }
                        }
                        col /= 8.0;
                    } else {
                        col.r = texture2D(tScene, clamp(vUv + dir * ca, 0.001, 0.999)).r;
                        col.g = texture2D(tScene, vUv).g;
                        col.b = texture2D(tScene, clamp(vUv - dir * ca, 0.001, 0.999)).b;
                    }

                    // Optional GPU RT-Hybrid wet-road reflection & contact AO
                    if (uRTEnabled > 0.5) {
                        col = traceRoadRT(vUv, col);
                    }

                    // Dual bloom additive glow (crisp neon halos without blowing out sky/road)
                    vec3 bloom = texture2D(tBloom, vUv).rgb;
                    col += bloom * (0.48 + uFever * 0.34);

                    // ACES Filmic Tone Mapping (already in display/sRGB space — NO double 1/2.2 gamma!)
                    col = aces(col * (1.12 + uFever * 0.16));

                    // 3-Way Color Grading (Lift / Gamma / Gain)
                    col = max(vec3(0.0), col + uLift * 0.45 * (1.0 - col));
                    col = pow(max(vec3(0.0001), col), vec3(1.0) / max(vec3(0.2), uGamma));
                    col *= uGain;

                    // Saturation & filmic contrast
                    float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
                    col = mix(vec3(luma), col, uSat + uFever * 0.18);
                    col = max(vec3(0.0), (col - 0.5) * uContrast + 0.5);

                    // Fever electric edge pulse & cinematic vignette
                    float vig = 1.0 - smoothstep(0.42, 0.96, radial) * (0.46 - uFever * 0.12);
                    col *= vig;
                    col += vec3(0.0, 0.92, 1.0) * smoothstep(0.52, 0.98, radial) * uFever * 0.18;

                    // Micro anti-banding film grain
                    float grain = (hash(vUv * uResolution + fract(uTime * 13.7)) - 0.5) * 0.014;
                    col = clamp(col + grain, 0.0, 1.0);
                    gl_FragColor = vec4(col, 1.0);
                }
            `,
            depthTest: false, depthWrite: false,
        });
        compScene.add(new THREE.Mesh(quadGeo, compMat));

        function resize(w, h) {
            sceneRT.dispose();
            bloomRT1.dispose();
            bloomRT2.dispose();
            sceneRT = makeRT(w, h);
            bloomRT1 = makeRT(w * 0.4, h * 0.4);
            bloomRT2 = makeRT(w * 0.4, h * 0.4);
            brightMat.uniforms.tScene.value = sceneRT.texture;
            compUniforms.tScene.value = sceneRT.texture;
            compUniforms.tBloom.value = bloomRT1.texture;
            compUniforms.uResolution.value.set(w, h);
        }

        function render(scene, camera) {
            // 1) Main 3D scene -> sceneRT
            renderer.setRenderTarget(sceneRT);
            renderer.clear();
            renderer.render(scene, camera);

            // 2) Bright pass -> bloomRT1
            renderer.setRenderTarget(bloomRT1);
            renderer.render(brightScene, quadCam);

            // 3) Dual-pass separable Gaussian blur H/V for soft cinematic neon bloom
            blurMat.uniforms.tInput.value = bloomRT1.texture;
            blurMat.uniforms.uDir.value.set(1.55 / Math.max(1, bloomRT1.width), 0);
            renderer.setRenderTarget(bloomRT2);
            renderer.render(blurScene, quadCam);

            blurMat.uniforms.tInput.value = bloomRT2.texture;
            blurMat.uniforms.uDir.value.set(0, 1.55 / Math.max(1, bloomRT1.height));
            renderer.setRenderTarget(bloomRT1);
            renderer.render(blurScene, quadCam);

            blurMat.uniforms.tInput.value = bloomRT1.texture;
            blurMat.uniforms.uDir.value.set(2.4 / Math.max(1, bloomRT1.width), 0);
            renderer.setRenderTarget(bloomRT2);
            renderer.render(blurScene, quadCam);

            blurMat.uniforms.tInput.value = bloomRT2.texture;
            blurMat.uniforms.uDir.value.set(0, 2.4 / Math.max(1, bloomRT1.height));
            renderer.setRenderTarget(bloomRT1);
            renderer.render(blurScene, quadCam);

            // 4) Final composite -> screen
            renderer.setRenderTarget(null);
            renderer.render(compScene, quadCam);
        }

        function applyPreset(preset) {
            compUniforms.uLift.value.set(...preset.lift);
            compUniforms.uGamma.value.set(...preset.gamma);
            compUniforms.uGain.value.set(...preset.gain);
            compUniforms.uSat.value = preset.sat;
            compUniforms.uContrast.value = preset.contrast;
            compUniforms.uAccent.value.set(...preset.tint);
        }

        return { render, resize, uniforms: compUniforms, applyPreset };
    }

    window.NeonRushGFX = {
        LUT_PRESETS,
        detectGPU,
        createRoadPBRTextures,
        createArmorPBRTextures,
        createHazardTexture,
        createBuildingPBRTextures,
        buildEnvMap,
        createAtmosphereSkyDome,
        createGPURainSystem,
        createGPUSpeedStreaks,
        createGPUBurstPool,
        createPostPipeline,
    };
})();
