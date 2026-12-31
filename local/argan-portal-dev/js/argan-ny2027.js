/**
 * Argan New Year 2027 Live Countdown & Milestone Fireworks Engine
 * - Live countdown to 2027-01-01 00:00:00 (with subtle server clock drift sync)
 * - Automatic full-screen canvas fireworks at 30 min, 15 min, 5 min, and 0 min (Grand Finale)
 * - Non-invasive standalone widget matching argan.fun OLED/cyber/pill aesthetics
 * - Supports Czech (cs) & English (en) via ArganI18n
 */
(function () {
    'use strict';
    if (window.__ARGAN_NY2027_LOADED__) return;
    window.__ARGAN_NY2027_LOADED__ = true;

    const TARGET_YEAR = 2027;
    const TARGET_DATE = new Date(TARGET_YEAR, 0, 1, 0, 0, 0, 0);
    const BASE_TARGET_MS = TARGET_DATE.getTime();
    const SESSION_PREFIX = 'argan_ny2027_fired_';
    const SFX_STORAGE_KEY = 'argan_ny2027_sfx';
    const COMPACT_STORAGE_KEY = 'argan_ny2027_compact';

    const MILESTONES = [
        {
            id: '30m',
            minutes: 30,
            thresholdMs: 30 * 60 * 1000,
            graceMs: 45 * 1000,
            durationMs: 26000,
            intensity: 1.0,
            salvoIntervalMs: 650,
            fanCount: 3,
            chipLabel: '30 min',
            timeLabel: '23:30',
            titleCs: '🎆 30 MINUT DO ROKU 2027!',
            titleEn: '🎆 30 MINUTES UNTIL 2027!',
            subCs: 'Půlhodinový ohňostroj právě startuje!',
            subEn: 'Half-hour countdown fireworks are live!'
        },
        {
            id: '15m',
            minutes: 15,
            thresholdMs: 15 * 60 * 1000,
            graceMs: 45 * 1000,
            durationMs: 34000,
            intensity: 1.35,
            salvoIntervalMs: 490,
            fanCount: 4,
            chipLabel: '15 min',
            timeLabel: '23:45',
            titleCs: '🎆 UŽ JEN 15 MINUT DO 2027!',
            titleEn: '🎆 ONLY 15 MINUTES TO 2027!',
            subCs: 'Čtvrthodina do půlnoci — rozpalujeme oblohu!',
            subEn: 'Quarter hour to midnight — lighting up the sky!'
        },
        {
            id: '5m',
            minutes: 5,
            thresholdMs: 5 * 60 * 1000,
            graceMs: 45 * 1000,
            durationMs: 45000,
            intensity: 1.75,
            salvoIntervalMs: 360,
            fanCount: 5,
            chipLabel: '5 min',
            timeLabel: '23:55',
            titleCs: '🔥 POSLEDNÍCH 5 MINUT DO 2027!',
            titleEn: '🔥 FINAL 5 MINUTES UNTIL 2027!',
            subCs: 'Připravte se na velký půlnoční odpočet!',
            subEn: 'Get ready for the grand midnight countdown!'
        },
        {
            id: '0m',
            minutes: 0,
            thresholdMs: 0,
            graceMs: 180 * 1000,
            durationMs: 95000,
            intensity: 2.6,
            salvoIntervalMs: 240,
            fanCount: 7,
            chipLabel: '0 min',
            timeLabel: '00:00',
            titleCs: '🥂 ŠŤASTNÝ NOVÝ ROK 2027! 🎆',
            titleEn: '🥂 HAPPY NEW YEAR 2027! 🎆',
            subCs: 'Vítej v roce 2027 na argan.fun — velký půlnoční ohňostroj!',
            subEn: 'Welcome to 2027 on argan.fun — grand midnight fireworks!'
        }
    ];

    const DEMO_SHOW = {
        id: 'demo',
        minutes: null,
        durationMs: 12000,
        intensity: 1.3,
        salvoIntervalMs: 460,
        fanCount: 3,
        titleCs: '🎆 ZKUŠEBNÍ SALVA 2027',
        titleEn: '🎆 2027 FIREWORKS PREVIEW',
        subCs: 'Automatický ohňostroj se spustí 30, 15, 5 a 0 min před půlnocí.',
        subEn: 'Auto fireworks trigger at 30, 15, 5, and 0 min before midnight.'
    };

    const PALETTES = [
        [186, 326, 48],
        [45, 36, 54],
        [278, 190, 330],
        [148, 186, 52],
        [12, 42, 345],
        [205, 245, 48]
    ];

    function getLang() {
        try {
            if (window.ArganI18n && typeof window.ArganI18n.getLang === 'function') {
                return window.ArganI18n.getLang() === 'en' ? 'en' : 'cs';
            }
            return localStorage.getItem('argan_lang') === 'en' ? 'en' : 'cs';
        } catch (_) {
            return 'cs';
        }
    }

    function t(cs, en) {
        return getLang() === 'en' ? en : cs;
    }

    function pad2(n) {
        return String(Math.max(0, Math.floor(n))).padStart(2, '0');
    }

    function readSessionFired(id) {
        try { return sessionStorage.getItem(SESSION_PREFIX + id) === '1'; } catch (_) { return false; }
    }

    function writeSessionFired(id) {
        try { sessionStorage.setItem(SESSION_PREFIX + id, '1'); } catch (_) {}
    }

    class FireworksAudio {
        constructor() {
            this.ctx = null;
            this.noiseBuf = null;
            this.enabled = true;
            try {
                const saved = localStorage.getItem(SFX_STORAGE_KEY);
                if (saved === '0') this.enabled = false;
            } catch (_) {}
            this._bindUnlock();
        }

        _bindUnlock() {
            const unlock = () => {
                if (!this.enabled) return;
                this.ensureUnlocked();
            };
            window.addEventListener('pointerdown', unlock, { passive: true, once: false });
            window.addEventListener('keydown', unlock, { passive: true, once: false });
        }

        ensureUnlocked() {
            try {
                const AC = window.AudioContext || window.webkitAudioContext;
                if (!AC) return false;
                if (!this.ctx) {
                    this.ctx = new AC();
                    const sr = this.ctx.sampleRate;
                    const len = Math.floor(sr * 1.2);
                    const buf = this.ctx.createBuffer(1, len, sr);
                    const ch = buf.getChannelData(0);
                    for (let i = 0; i < len; i++) ch[i] = Math.random() * 2 - 1;
                    this.noiseBuf = buf;
                }
                if (this.ctx.state === 'suspended') {
                    this.ctx.resume().catch(() => {});
                }
                return this.ctx.state === 'running';
            } catch (_) {
                return false;
            }
        }

        setEnabled(on) {
            this.enabled = Boolean(on);
            try { localStorage.setItem(SFX_STORAGE_KEY, this.enabled ? '1' : '0'); } catch (_) {}
            if (this.enabled) this.ensureUnlocked();
        }

        isReady() {
            return this.enabled && this.ctx && this.ctx.state === 'running' && this.noiseBuf;
        }

        playLaunch() {
            if (!this.isReady()) return;
            try {
                const now = this.ctx.currentTime;
                const src = this.ctx.createBufferSource();
                src.buffer = this.noiseBuf;
                const filter = this.ctx.createBiquadFilter();
                filter.type = 'bandpass';
                filter.frequency.setValueAtTime(650 + Math.random() * 350, now);
                filter.frequency.exponentialRampToValueAtTime(2200, now + 0.32);
                filter.Q.value = 3.2;

                const gain = this.ctx.createGain();
                gain.gain.setValueAtTime(0.0001, now);
                gain.gain.linearRampToValueAtTime(0.032, now + 0.05);
                gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.36);

                src.connect(filter);
                filter.connect(gain);
                gain.connect(this.ctx.destination);
                src.start(now);
                src.stop(now + 0.38);
            } catch (_) {}
        }

        playBurst(power) {
            if (!this.isReady()) return;
            try {
                const now = this.ctx.currentTime;
                const vol = Math.min(0.22, 0.09 + (power || 1) * 0.045);

                const osc = this.ctx.createOscillator();
                osc.type = 'sine';
                osc.frequency.setValueAtTime(115 + Math.random() * 35, now);
                osc.frequency.exponentialRampToValueAtTime(32, now + 0.32);
                const oscGain = this.ctx.createGain();
                oscGain.gain.setValueAtTime(vol * 0.85, now);
                oscGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.35);
                osc.connect(oscGain);
                oscGain.connect(this.ctx.destination);
                osc.start(now);
                osc.stop(now + 0.36);

                const src = this.ctx.createBufferSource();
                src.buffer = this.noiseBuf;
                const lp = this.ctx.createBiquadFilter();
                lp.type = 'lowpass';
                lp.frequency.setValueAtTime(1400 + Math.random() * 600, now);
                lp.frequency.exponentialRampToValueAtTime(180, now + 0.55);

                const nGain = this.ctx.createGain();
                nGain.gain.setValueAtTime(vol, now);
                nGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.58);

                src.connect(lp);
                lp.connect(nGain);
                nGain.connect(this.ctx.destination);
                src.start(now);
                src.stop(now + 0.6);
            } catch (_) {}
        }

        playCrackle() {
            if (!this.isReady()) return;
            try {
                const now = this.ctx.currentTime;
                const src = this.ctx.createBufferSource();
                src.buffer = this.noiseBuf;
                const hp = this.ctx.createBiquadFilter();
                hp.type = 'highpass';
                hp.frequency.setValueAtTime(2800 + Math.random() * 1400, now);
                const gain = this.ctx.createGain();
                gain.gain.setValueAtTime(0.045, now);
                gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.08);
                src.connect(hp);
                hp.connect(gain);
                gain.connect(this.ctx.destination);
                src.start(now);
                src.stop(now + 0.09);
            } catch (_) {}
        }
    }

    class FireworksEngine {
        constructor(audio) {
            this.audio = audio;
            this.canvas = null;
            this.ctx = null;
            this.w = 0;
            this.h = 0;
            this.dpr = 1;
            this.rockets = [];
            this.particles = [];
            this.flashes = [];
            this.rafId = null;
            this.lastTs = 0;
            this.activeShow = null;
            this.showEndTs = 0;
            this.nextLaunchTs = 0;
            this.maxParticles = 1400;
            this.reducedMotion = false;
            try {
                this.reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
            } catch (_) {}
        }

        mount() {
            if (this.canvas) return;
            const c = document.createElement('canvas');
            c.id = 'ny2027-fireworks-canvas';
            c.setAttribute('aria-hidden', 'true');
            document.body.appendChild(c);
            this.canvas = c;
            this.ctx = c.getContext('2d', { alpha: true });
            this.resize();
            window.addEventListener('resize', () => this.resize(), { passive: true });
        }

        resize() {
            if (!this.canvas || !this.ctx) return;
            this.dpr = Math.min(window.devicePixelRatio || 1, 2);
            this.w = window.innerWidth;
            this.h = window.innerHeight;
            this.canvas.width = Math.floor(this.w * this.dpr);
            this.canvas.height = Math.floor(this.h * this.dpr);
            this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
        }

        startShow(config) {
            this.mount();
            const now = performance.now();
            const duration = this.reducedMotion ? Math.min(config.durationMs, 10000) : config.durationMs;
            this.activeShow = config;
            this.showEndTs = Math.max(this.showEndTs, now + duration);
            this.nextLaunchTs = now + 260;

            const fanCount = this.reducedMotion ? Math.min(2, config.fanCount || 2) : (config.fanCount || 3);
            this.launchFanVolley(fanCount, config.intensity || 1.2);
            this._ensureLoop();
        }

        stopShow() {
            this.activeShow = null;
            this.showEndTs = 0;
        }

        isShowing() {
            return Boolean(this.activeShow && performance.now() < this.showEndTs);
        }

        launchFanVolley(count, intensity) {
            this.mount();
            const palette = PALETTES[Math.floor(Math.random() * PALETTES.length)];
            for (let i = 0; i < count; i++) {
                const frac = count === 1 ? 0.5 : (0.16 + (0.68 * i) / (count - 1));
                const jitter = (Math.random() - 0.5) * 0.06;
                const x = this.w * Math.max(0.1, Math.min(0.9, frac + jitter));
                const targetY = this.h * (0.16 + Math.random() * 0.28);
                const hue = palette[i % palette.length] + (Math.random() * 14 - 7);
                this._spawnRocket(x, targetY, hue, intensity, null);
            }
            this._ensureLoop();
        }

        _spawnRocket(startX, targetY, hue, intensity, forcedType) {
            const x = startX !== undefined ? startX : this.w * (0.12 + Math.random() * 0.76);
            const ty = targetY !== undefined ? targetY : this.h * (0.14 + Math.random() * 0.34);
            const startY = this.h + 12;
            const distY = Math.max(120, startY - ty);
            const gravity = 440;
            const vy = -Math.sqrt(2 * gravity * distY) * (0.98 + Math.random() * 0.06);
            const vx = (Math.random() - 0.5) * 110;
            const types = ['peony', 'chrysanthemum', 'willow', 'doubleRing', 'star', 'crackle'];
            const type = forcedType || types[Math.floor(Math.random() * types.length)];
            this.rockets.push({
                x,
                y: startY,
                vx,
                vy,
                targetY: ty,
                gravity,
                hue: ((hue % 360) + 360) % 360,
                intensity: intensity || 1,
                type,
                trail: [{ x, y: startY }],
                age: 0
            });
            this.audio.playLaunch();
        }

        _explodeRocket(r) {
            const palette = PALETTES[Math.floor(Math.random() * PALETTES.length)];
            const baseHue = r.hue;
            const altHue = palette[Math.floor(Math.random() * palette.length)];
            const scale = (0.85 + Math.random() * 0.35) * Math.min(1.55, 0.8 + r.intensity * 0.28);
            const budget = Math.max(20, this.maxParticles - this.particles.length);

            this.flashes.push({
                x: r.x,
                y: r.y,
                radius: 130 * scale,
                hue: baseHue,
                alpha: 0.24,
                decay: 1.5
            });

            this.audio.playBurst(r.intensity);

            const pushP = (p) => {
                if (this.particles.length < this.maxParticles) {
                    this.particles.push(p);
                }
            };

            if (r.type === 'doubleRing') {
                const outerN = Math.min(Math.floor(64 * scale), Math.floor(budget * 0.65));
                const innerN = Math.min(Math.floor(34 * scale), Math.floor(budget * 0.35));
                const outerSpd = (230 + Math.random() * 60) * scale;
                const innerSpd = outerSpd * 0.52;
                for (let i = 0; i < outerN; i++) {
                    const a = (Math.PI * 2 * i) / outerN + (Math.random() - 0.5) * 0.04;
                    const s = outerSpd * (0.94 + Math.random() * 0.12);
                    pushP(this._makeParticle(r.x, r.y, Math.cos(a) * s, Math.sin(a) * s, baseHue, {
                        drag: 0.962, gravity: 105, decay: 0.72 + Math.random() * 0.25, size: 2.5, trailMax: 8
                    }));
                }
                for (let i = 0; i < innerN; i++) {
                    const a = (Math.PI * 2 * i) / innerN;
                    const s = innerSpd * (0.92 + Math.random() * 0.14);
                    pushP(this._makeParticle(r.x, r.y, Math.cos(a) * s, Math.sin(a) * s, altHue, {
                        drag: 0.958, gravity: 95, decay: 0.85 + Math.random() * 0.25, size: 2.2, trailMax: 6, strobe: true
                    }));
                }
            } else if (r.type === 'star') {
                const points = 5;
                const count = Math.min(Math.floor(90 * scale), budget);
                const rot = Math.random() * Math.PI * 2;
                for (let i = 0; i < count; i++) {
                    const a = (Math.PI * 2 * i) / count;
                    const starShape = 0.55 + 0.45 * Math.cos(points * a);
                    const spd = (150 + 185 * starShape) * scale * (0.94 + Math.random() * 0.12);
                    const hue = i % 2 === 0 ? baseHue : 46;
                    pushP(this._makeParticle(r.x, r.y, Math.cos(a + rot) * spd, Math.sin(a + rot) * spd, hue, {
                        drag: 0.96, gravity: 95, decay: 0.68 + Math.random() * 0.25, size: 2.6, trailMax: 8, strobe: true
                    }));
                }
            } else if (r.type === 'willow') {
                const count = Math.min(Math.floor(88 * scale), budget);
                for (let i = 0; i < count; i++) {
                    const a = Math.random() * Math.PI * 2;
                    const spd = (80 + Math.random() * 210) * scale;
                    const goldHue = 38 + Math.random() * 16;
                    pushP(this._makeParticle(r.x, r.y, Math.cos(a) * spd, Math.sin(a) * spd, goldHue, {
                        drag: 0.952, gravity: 175, decay: 0.44 + Math.random() * 0.22, size: 2.3, trailMax: 11, strobe: true, light: 72
                    }));
                }
            } else if (r.type === 'crackle') {
                const count = Math.min(Math.floor(58 * scale), budget);
                for (let i = 0; i < count; i++) {
                    const a = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.12;
                    const spd = (140 + Math.random() * 155) * scale;
                    pushP(this._makeParticle(r.x, r.y, Math.cos(a) * spd, Math.sin(a) * spd, i % 3 === 0 ? altHue : baseHue, {
                        drag: 0.956, gravity: 120, decay: 0.9 + Math.random() * 0.25, size: 2.7, trailMax: 7, split: i % 3 === 0
                    }));
                }
            } else if (r.type === 'chrysanthemum') {
                const count = Math.min(Math.floor(96 * scale), budget);
                for (let i = 0; i < count; i++) {
                    const a = Math.random() * Math.PI * 2;
                    const spd = (110 + Math.random() * 225) * scale;
                    const hue = baseHue + (Math.random() * 28 - 14);
                    pushP(this._makeParticle(r.x, r.y, Math.cos(a) * spd, Math.sin(a) * spd, hue, {
                        drag: 0.964, gravity: 125, decay: 0.58 + Math.random() * 0.26, size: 2.4, trailMax: 10
                    }));
                }
            } else {
                const count = Math.min(Math.floor(82 * scale), budget);
                for (let i = 0; i < count; i++) {
                    const a = Math.random() * Math.PI * 2;
                    const spd = (90 + Math.random() * 210) * scale;
                    const hue = i % 4 === 0 ? altHue : baseHue + (Math.random() * 22 - 11);
                    pushP(this._makeParticle(r.x, r.y, Math.cos(a) * spd, Math.sin(a) * spd, hue, {
                        drag: 0.96, gravity: 115, decay: 0.66 + Math.random() * 0.3, size: 2.6, trailMax: 7, strobe: i % 5 === 0
                    }));
                }
            }
        }

        _makeParticle(x, y, vx, vy, hue, opts) {
            return {
                x,
                y,
                vx,
                vy,
                hue: ((hue % 360) + 360) % 360,
                light: opts.light || (62 + Math.random() * 14),
                alpha: 1,
                decay: opts.decay || 0.72,
                gravity: opts.gravity || 120,
                drag: opts.drag || 0.96,
                size: opts.size || 2.4,
                strobe: Boolean(opts.strobe),
                split: Boolean(opts.split),
                trailMax: opts.trailMax || 8,
                trail: [{ x, y }],
                phase: Math.random() * Math.PI * 2
            };
        }

        _spawnCrackleBurst(p) {
            this.audio.playCrackle();
            for (let i = 0; i < 6; i++) {
                if (this.particles.length >= this.maxParticles) break;
                const a = (Math.PI * 2 * i) / 6 + Math.random() * 0.5;
                const spd = 55 + Math.random() * 75;
                this.particles.push(this._makeParticle(p.x, p.y, Math.cos(a) * spd, Math.sin(a) * spd, 48 + Math.random() * 18, {
                    drag: 0.93, gravity: 140, decay: 1.9 + Math.random() * 0.6, size: 1.9, trailMax: 4, strobe: true, light: 80
                }));
            }
        }

        _ensureLoop() {
            if (this.rafId !== null) return;
            this.lastTs = performance.now();
            const step = (ts) => {
                const dt = Math.min(0.05, Math.max(0.001, (ts - this.lastTs) / 1000));
                this.lastTs = ts;
                this._update(ts, dt);
                this._render();
                const stillRunning = this.isShowing() || this.rockets.length > 0 || this.particles.length > 0 || this.flashes.length > 0;
                if (stillRunning) {
                    this.rafId = requestAnimationFrame(step);
                } else {
                    this.rafId = null;
                    this.activeShow = null;
                    if (this.ctx) this.ctx.clearRect(0, 0, this.w, this.h);
                }
            };
            this.rafId = requestAnimationFrame(step);
        }

        _update(ts, dt) {
            if (this.activeShow && ts < this.showEndTs && ts >= this.nextLaunchTs) {
                const cfg = this.activeShow;
                const remainingShowMs = this.showEndTs - ts;
                const isMidnightFinale = cfg.id === '0m' && remainingShowMs < 15000;
                const palette = PALETTES[Math.floor(Math.random() * PALETTES.length)];
                const baseHue = palette[Math.floor(Math.random() * palette.length)];

                if (isMidnightFinale && Math.random() < 0.45) {
                    this.launchFanVolley(this.reducedMotion ? 2 : 4, cfg.intensity * 1.15);
                } else {
                    const count = this.reducedMotion ? 1 : (cfg.intensity >= 2.0 ? (Math.random() < 0.55 ? 2 : 1) : (Math.random() < 0.3 ? 2 : 1));
                    for (let i = 0; i < count; i++) {
                        const hue = baseHue + i * 45 + (Math.random() * 20 - 10);
                        this._spawnRocket(undefined, undefined, hue, cfg.intensity, null);
                    }
                }
                const jitter = 0.65 + Math.random() * 0.7;
                const interval = (isMidnightFinale ? cfg.salvoIntervalMs * 0.68 : cfg.salvoIntervalMs) * jitter;
                this.nextLaunchTs = ts + Math.max(120, interval);
            }

            for (let i = this.rockets.length - 1; i >= 0; i--) {
                const r = this.rockets[i];
                r.age += dt;
                r.x += r.vx * dt;
                r.y += r.vy * dt;
                r.vy += r.gravity * dt;
                r.trail.push({ x: r.x, y: r.y });
                if (r.trail.length > 12) r.trail.shift();

                if (Math.random() < 0.55 && this.particles.length < this.maxParticles) {
                    this.particles.push(this._makeParticle(
                        r.x, r.y,
                        (Math.random() - 0.5) * 40,
                        40 + Math.random() * 60,
                        38 + Math.random() * 14,
                        { drag: 0.94, gravity: 180, decay: 2.8, size: 1.5, trailMax: 3, light: 78 }
                    ));
                }

                if (r.vy >= -25 || r.y <= r.targetY || r.age > 2.4) {
                    this._explodeRocket(r);
                    this.rockets.splice(i, 1);
                }
            }

            const frameDragScale = dt * 60;
            for (let i = this.particles.length - 1; i >= 0; i--) {
                const p = this.particles[i];
                const d = Math.pow(p.drag, frameDragScale);
                p.vx *= d;
                p.vy *= d;
                p.vy += p.gravity * dt;
                p.x += p.vx * dt;
                p.y += p.vy * dt;
                p.alpha -= p.decay * dt;
                p.phase += dt * 22;

                p.trail.push({ x: p.x, y: p.y });
                if (p.trail.length > p.trailMax) p.trail.shift();

                if (p.split && p.alpha < 0.42) {
                    p.split = false;
                    this._spawnCrackleBurst(p);
                }

                if (p.alpha <= 0.015 || p.y > this.h + 40) {
                    this.particles.splice(i, 1);
                }
            }

            for (let i = this.flashes.length - 1; i >= 0; i--) {
                const f = this.flashes[i];
                f.alpha -= f.decay * dt;
                if (f.alpha <= 0.005) this.flashes.splice(i, 1);
            }
        }

        _render() {
            const ctx = this.ctx;
            if (!ctx) return;
            ctx.clearRect(0, 0, this.w, this.h);
            ctx.save();
            ctx.globalCompositeOperation = 'lighter';
            ctx.lineCap = 'round';

            for (let i = 0; i < this.flashes.length; i++) {
                const f = this.flashes[i];
                const g = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, f.radius);
                g.addColorStop(0, `hsla(${f.hue}, 100%, 75%, ${f.alpha})`);
                g.addColorStop(0.45, `hsla(${f.hue}, 95%, 55%, ${f.alpha * 0.45})`);
                g.addColorStop(1, `hsla(${f.hue}, 95%, 50%, 0)`);
                ctx.fillStyle = g;
                ctx.beginPath();
                ctx.arc(f.x, f.y, f.radius, 0, Math.PI * 2);
                ctx.fill();
            }

            for (let i = 0; i < this.rockets.length; i++) {
                const r = this.rockets[i];
                const tr = r.trail;
                if (tr.length > 1) {
                    for (let j = 1; j < tr.length; j++) {
                        const frac = j / tr.length;
                        ctx.strokeStyle = `hsla(42, 100%, 74%, ${frac * 0.85})`;
                        ctx.lineWidth = 1.4 + frac * 1.8;
                        ctx.beginPath();
                        ctx.moveTo(tr[j - 1].x, tr[j - 1].y);
                        ctx.lineTo(tr[j].x, tr[j].y);
                        ctx.stroke();
                    }
                }
                ctx.fillStyle = '#fff9e6';
                ctx.beginPath();
                ctx.arc(r.x, r.y, 2.7, 0, Math.PI * 2);
                ctx.fill();
            }

            for (let i = 0; i < this.particles.length; i++) {
                const p = this.particles[i];
                let a = Math.max(0, Math.min(1, p.alpha));
                if (p.strobe) {
                    a *= 0.55 + 0.45 * Math.sin(p.phase);
                }
                if (a <= 0.02) continue;

                const tr = p.trail;
                if (tr.length > 1) {
                    ctx.beginPath();
                    ctx.moveTo(tr[0].x, tr[0].y);
                    for (let j = 1; j < tr.length; j++) {
                        ctx.lineTo(tr[j].x, tr[j].y);
                    }
                    ctx.strokeStyle = `hsla(${p.hue}, 100%, ${p.light}%, ${a * 0.72})`;
                    ctx.lineWidth = Math.max(1, p.size * (0.45 + 0.55 * a));
                    ctx.stroke();
                }

                ctx.fillStyle = `hsla(${p.hue}, 100%, ${Math.min(95, p.light + 22)}%, ${a})`;
                ctx.beginPath();
                ctx.arc(p.x, p.y, Math.max(1, p.size * (0.65 + 0.45 * a)), 0, Math.PI * 2);
                ctx.fill();
            }

            ctx.restore();
        }
    }

    function injectStyles() {
        if (document.getElementById('ny2027-styles')) return;
        const style = document.createElement('style');
        style.id = 'ny2027-styles';
        style.textContent = `
            #ny2027-fireworks-canvas {
                position: fixed !important;
                inset: 0 !important;
                width: 100vw !important;
                height: 100vh !important;
                pointer-events: none !important;
                z-index: 95 !important;
                background: transparent !important;
            }
            .ny2027-toast {
                position: fixed;
                top: 96px;
                left: 50%;
                transform: translate(-50%, -24px) scale(0.95);
                opacity: 0;
                pointer-events: none;
                z-index: 9998;
                max-width: min(92vw, 660px);
                padding: 0.9rem 1.65rem;
                border-radius: 999px;
                background: linear-gradient(135deg, rgba(10, 12, 28, 0.95), rgba(32, 12, 54, 0.94));
                border: 1.5px solid rgba(255, 212, 38, 0.88);
                box-shadow: 0 0 36px rgba(255, 212, 38, 0.45), 0 0 24px rgba(0, 240, 255, 0.32);
                text-align: center;
                backdrop-filter: blur(14px);
                -webkit-backdrop-filter: blur(14px);
                transition: opacity 0.4s ease, transform 0.45s cubic-bezier(0.22, 1, 0.36, 1);
            }
            @media (max-width: 900px) {
                .ny2027-toast {
                    top: 148px;
                    padding: 0.72rem 1.15rem;
                }
            }
            .ny2027-toast.visible {
                opacity: 1;
                transform: translate(-50%, 0) scale(1);
            }
            .ny2027-toast-title {
                font-family: 'Orbitron', sans-serif;
                font-size: clamp(1rem, 2.2vw, 1.35rem);
                font-weight: 900;
                letter-spacing: 1px;
                background: linear-gradient(90deg, #ffd426, #ffffff, #00f0ff, #ff4fb8);
                -webkit-background-clip: text;
                background-clip: text;
                color: transparent;
            }
            .ny2027-toast-sub {
                font-family: 'Rajdhani', sans-serif;
                font-size: 0.98rem;
                font-weight: 600;
                color: #e2e8f0;
                margin-top: 0.15rem;
            }
            .ny2027-final10 {
                position: fixed;
                inset: 0;
                display: flex;
                align-items: center;
                justify-content: center;
                pointer-events: none;
                z-index: 94;
                opacity: 0;
                transition: opacity 0.25s ease;
            }
            .ny2027-final10.active {
                opacity: 1;
            }
            .ny2027-final10-num {
                font-family: 'Orbitron', sans-serif;
                font-size: clamp(6rem, 22vw, 15rem);
                font-weight: 900;
                line-height: 1;
                color: #ffd426;
                text-shadow: 0 0 40px rgba(255, 212, 38, 0.78), 0 0 90px rgba(255, 0, 127, 0.55);
                animation: ny2027Pop 0.95s cubic-bezier(0.22, 1, 0.36, 1);
            }
            @keyframes ny2027Pop {
                0% { transform: scale(1.42); opacity: 0.25; }
                25% { transform: scale(1); opacity: 1; }
                100% { transform: scale(0.92); opacity: 0.72; }
            }
            .ny2027-banner {
                position: relative;
                overflow: hidden;
                margin: 0 0 1.45rem;
                padding: 1.15rem 1.4rem;
                border-radius: 22px;
                background:
                    radial-gradient(circle at 12% 18%, rgba(255, 212, 38, 0.16), transparent 44%),
                    radial-gradient(circle at 88% 22%, rgba(0, 240, 255, 0.16), transparent 45%),
                    radial-gradient(circle at 52% 110%, rgba(255, 0, 127, 0.15), transparent 52%),
                    rgba(7, 9, 20, 0.88);
                border: 1.5px solid rgba(255, 212, 38, 0.42);
                box-shadow: 0 10px 34px rgba(0, 0, 0, 0.55), 0 0 26px rgba(0, 240, 255, 0.12), inset 0 1px 0 rgba(255, 255, 255, 0.12);
                backdrop-filter: blur(14px);
                -webkit-backdrop-filter: blur(14px);
                color: #f8fafc;
                transition: border-color 0.3s ease, box-shadow 0.3s ease, padding 0.25s ease;
            }
            .ny2027-banner.is-celebrating {
                border-color: rgba(255, 212, 38, 0.92);
                box-shadow: 0 0 42px rgba(255, 212, 38, 0.34), 0 0 32px rgba(255, 0, 127, 0.24), inset 0 1px 0 rgba(255, 255, 255, 0.22);
            }
            .ny2027-banner.is-final-minute {
                border-color: rgba(255, 0, 127, 0.85);
                animation: ny2027UrgentGlow 1.15s ease-in-out infinite;
            }
            @keyframes ny2027UrgentGlow {
                0%, 100% { box-shadow: 0 0 24px rgba(255, 0, 127, 0.28), 0 0 26px rgba(255, 212, 38, 0.24); }
                50% { box-shadow: 0 0 42px rgba(255, 0, 127, 0.52), 0 0 42px rgba(255, 212, 38, 0.48); }
            }
            .ny2027-banner::before {
                content: '';
                position: absolute;
                inset: 0;
                pointer-events: none;
                background: linear-gradient(110deg, transparent 30%, rgba(255, 212, 38, 0.08) 48%, rgba(0, 240, 255, 0.08) 54%, transparent 72%);
                background-size: 220% 100%;
                animation: ny2027Shimmer 7s linear infinite;
            }
            @keyframes ny2027Shimmer {
                0% { background-position: 120% 0; }
                100% { background-position: -120% 0; }
            }
            .ny2027-row {
                position: relative;
                z-index: 1;
                display: flex;
                align-items: center;
                justify-content: space-between;
                gap: 1.15rem;
                flex-wrap: wrap;
                padding-right: 2.6rem;
            }
            .ny2027-head {
                display: flex;
                flex-direction: column;
                gap: 0.3rem;
                min-width: 220px;
                flex: 1 1 250px;
            }
            .ny2027-eyebrow {
                display: inline-flex;
                align-items: center;
                gap: 0.45rem;
                align-self: flex-start;
                padding: 0.2rem 0.72rem;
                border-radius: 999px;
                background: rgba(255, 212, 38, 0.14);
                border: 1px solid rgba(255, 212, 38, 0.48);
                color: #ffd426;
                font-family: 'Orbitron', sans-serif;
                font-size: 0.68rem;
                font-weight: 800;
                letter-spacing: 1px;
                text-transform: uppercase;
            }
            .ny2027-live-dot {
                width: 7px;
                height: 7px;
                border-radius: 50%;
                background: #ff2a85;
                box-shadow: 0 0 10px #ff2a85;
                animation: ny2027Blink 1.1s ease-in-out infinite;
            }
            @keyframes ny2027Blink {
                0%, 100% { opacity: 1; transform: scale(1); }
                50% { opacity: 0.35; transform: scale(0.75); }
            }
            .ny2027-title {
                font-family: 'Orbitron', sans-serif;
                font-size: clamp(1.1rem, 2vw, 1.5rem);
                font-weight: 900;
                letter-spacing: 0.6px;
                color: #ffffff;
                text-shadow: 0 0 18px rgba(0, 240, 255, 0.38);
                line-height: 1.2;
            }
            .ny2027-banner.is-celebrating .ny2027-title {
                color: #ffd426;
                text-shadow: 0 0 22px rgba(255, 212, 38, 0.65);
            }
            .ny2027-sub {
                font-family: 'Rajdhani', sans-serif;
                font-size: 0.98rem;
                font-weight: 500;
                color: #cbd5e1;
            }
            .ny2027-sub strong {
                color: #ffd426;
                font-weight: 700;
            }
            .ny2027-clock {
                display: flex;
                align-items: center;
                gap: 0.42rem;
                flex-shrink: 0;
            }
            .ny2027-unit {
                min-width: 68px;
                padding: 0.5rem 0.65rem 0.42rem;
                border-radius: 14px;
                background: rgba(0, 0, 0, 0.55);
                border: 1px solid rgba(0, 240, 255, 0.34);
                box-shadow: inset 0 0 14px rgba(0, 240, 255, 0.08), 0 4px 14px rgba(0, 0, 0, 0.45);
                text-align: center;
            }
            .ny2027-banner.is-celebrating .ny2027-unit {
                border-color: rgba(255, 212, 38, 0.65);
                box-shadow: inset 0 0 16px rgba(255, 212, 38, 0.14), 0 0 16px rgba(255, 212, 38, 0.2);
            }
            .ny2027-val {
                display: block;
                font-family: 'Orbitron', sans-serif;
                font-size: clamp(1.38rem, 2.7vw, 2.05rem);
                font-weight: 900;
                line-height: 1.05;
                color: #ffffff;
                text-shadow: 0 0 14px rgba(0, 240, 255, 0.5);
                font-variant-numeric: tabular-nums;
            }
            .ny2027-banner.is-celebrating .ny2027-val {
                color: #ffd426;
                text-shadow: 0 0 18px rgba(255, 212, 38, 0.72);
            }
            .ny2027-lbl {
                display: block;
                margin-top: 0.16rem;
                font-family: 'Orbitron', sans-serif;
                font-size: 0.6rem;
                font-weight: 700;
                letter-spacing: 0.9px;
                color: #94a3b8;
                text-transform: uppercase;
            }
            .ny2027-sep {
                font-family: 'Orbitron', sans-serif;
                font-size: clamp(1.2rem, 2.2vw, 1.7rem);
                font-weight: 900;
                color: #ffd426;
                opacity: 0.85;
                margin-top: -0.65rem;
                animation: ny2027SepPulse 1s steps(2, start) infinite;
            }
            @keyframes ny2027SepPulse {
                0% { opacity: 0.95; }
                50% { opacity: 0.35; }
                100% { opacity: 0.95; }
            }
            .ny2027-unit.is-hidden, .ny2027-sep.is-hidden {
                display: none;
            }
            .ny2027-footer {
                position: relative;
                z-index: 1;
                display: flex;
                align-items: center;
                justify-content: space-between;
                gap: 0.75rem;
                flex-wrap: wrap;
                margin-top: 0.95rem;
                padding-top: 0.82rem;
                border-top: 1px solid rgba(255, 255, 255, 0.1);
            }
            .ny2027-milestones {
                display: flex;
                align-items: center;
                gap: 0.45rem;
                flex-wrap: wrap;
            }
            .ny2027-ms-label {
                font-family: 'Orbitron', sans-serif;
                font-size: 0.68rem;
                font-weight: 700;
                letter-spacing: 0.7px;
                color: #94a3b8;
                text-transform: uppercase;
                margin-right: 0.18rem;
            }
            .ny2027-chip {
                appearance: none;
                display: inline-flex;
                align-items: center;
                gap: 0.32rem;
                padding: 0.28rem 0.72rem;
                border-radius: 999px;
                border: 1px solid rgba(148, 163, 184, 0.32);
                background: rgba(15, 23, 42, 0.62);
                color: #cbd5e1;
                font-family: 'Orbitron', sans-serif;
                font-size: 0.68rem;
                font-weight: 700;
                cursor: pointer;
                transition: all 0.2s ease;
            }
            .ny2027-chip:hover {
                border-color: #ffd426;
                color: #ffffff;
                transform: translateY(-1px);
            }
            .ny2027-chip .ny2027-chip-time {
                font-family: 'Rajdhani', sans-serif;
                font-size: 0.78rem;
                font-weight: 600;
                opacity: 0.75;
            }
            .ny2027-chip.is-next {
                border-color: rgba(0, 240, 255, 0.72);
                background: rgba(0, 240, 255, 0.14);
                color: #00f0ff;
                box-shadow: 0 0 14px rgba(0, 240, 255, 0.25);
            }
            .ny2027-chip.is-firing {
                border-color: #ffd426;
                background: linear-gradient(135deg, rgba(255, 212, 38, 0.3), rgba(255, 0, 127, 0.32));
                color: #fff;
                box-shadow: 0 0 18px rgba(255, 212, 38, 0.52);
            }
            .ny2027-chip.is-passed {
                border-color: rgba(52, 211, 153, 0.42);
                background: rgba(16, 185, 129, 0.12);
                color: #6ee7b7;
                opacity: 0.85;
            }
            .ny2027-actions {
                display: flex;
                align-items: center;
                gap: 0.45rem;
                flex-wrap: wrap;
            }
            .ny2027-act-btn {
                appearance: none;
                display: inline-flex;
                align-items: center;
                gap: 0.38rem;
                padding: 0.36rem 0.88rem;
                border-radius: 999px;
                border: 1px solid rgba(255, 212, 38, 0.55);
                background: linear-gradient(135deg, rgba(255, 212, 38, 0.22), rgba(255, 0, 127, 0.22));
                color: #fff;
                font-family: 'Orbitron', sans-serif;
                font-size: 0.7rem;
                font-weight: 800;
                cursor: pointer;
                transition: transform 0.18s ease, box-shadow 0.2s ease, border-color 0.2s ease;
            }
            .ny2027-act-btn:hover {
                transform: translateY(-1px);
                border-color: #ffd426;
                box-shadow: 0 0 18px rgba(255, 212, 38, 0.4);
            }
            .ny2027-act-btn.is-ghost {
                background: rgba(255, 255, 255, 0.06);
                border-color: rgba(255, 255, 255, 0.2);
                color: #cbd5e1;
                padding: 0.36rem 0.68rem;
            }
            .ny2027-act-btn.is-ghost:hover {
                border-color: rgba(0, 240, 255, 0.65);
                color: #fff;
                box-shadow: 0 0 12px rgba(0, 240, 255, 0.25);
            }
            .ny2027-banner.is-compact {
                padding: 0.68rem 1.05rem;
            }
            .ny2027-banner.is-compact .ny2027-footer,
            .ny2027-banner.is-compact .ny2027-sub {
                display: none;
            }
            .ny2027-banner.is-compact .ny2027-unit {
                min-width: 52px;
                padding: 0.3rem 0.45rem;
            }
            .ny2027-banner.is-compact .ny2027-val {
                font-size: 1.15rem;
            }
            .ny2027-compact-btn {
                position: absolute;
                top: 0.68rem;
                right: 0.78rem;
                z-index: 2;
                appearance: none;
                width: 26px;
                height: 26px;
                border-radius: 50%;
                border: 1px solid rgba(255, 255, 255, 0.2);
                background: rgba(0, 0, 0, 0.45);
                color: #cbd5e1;
                font-size: 0.85rem;
                line-height: 1;
                cursor: pointer;
                display: inline-flex;
                align-items: center;
                justify-content: center;
                transition: border-color 0.2s, color 0.2s;
            }
            .ny2027-compact-btn:hover {
                border-color: #00f0ff;
                color: #fff;
            }
            .ny2027-banner.is-compact .ny2027-row {
                padding-right: 2rem;
            }
            @media (max-width: 720px) {
                .ny2027-banner {
                    padding: 0.95rem 1rem;
                    border-radius: 18px;
                }
                .ny2027-clock {
                    width: 100%;
                    justify-content: center;
                }
                .ny2027-unit {
                    flex: 1 1 0;
                    min-width: 56px;
                    padding: 0.42rem 0.35rem;
                }
                .ny2027-footer {
                    flex-direction: column;
                    align-items: stretch;
                }
                .ny2027-actions {
                    justify-content: flex-end;
                }
            }
        `;
        (document.head || document.documentElement).appendChild(style);
    }

    function initNY2027() {
        const mainContent = document.querySelector('main.main-content') || document.querySelector('.main-content');
        if (!mainContent) return;
        if (document.getElementById('ny2027-banner')) return;

        injectStyles();

        const audio = new FireworksAudio();
        const engine = new FireworksEngine(audio);
        const firedAuto = new Set();

        let clockOffsetMs = 0;
        let simTargetMs = null;
        let prevRemainingMs = null;
        let currentFiringId = null;
        let firingClearTimer = null;
        let toastTimer = null;
        let lastFinal10Sec = null;
        let isCompact = false;
        try { isCompact = localStorage.getItem(COMPACT_STORAGE_KEY) === '1'; } catch (_) {}

        let testParam = '';
        try {
            const sp = new URLSearchParams(window.location.search || '');
            testParam = (sp.get('nytest') || '').trim().toLowerCase();
        } catch (_) {}

        function applyTestParam(param) {
            if (!param) return;
            if (param === '30m') simTargetMs = Date.now() + 30 * 60 * 1000 + 3000;
            else if (param === '15m') simTargetMs = Date.now() + 15 * 60 * 1000 + 3000;
            else if (param === '5m') simTargetMs = Date.now() + 5 * 60 * 1000 + 3000;
            else if (param === '0m' || param === '10s') simTargetMs = Date.now() + 10000;
            else {
                const sec = Number(param);
                if (Number.isFinite(sec) && sec >= -300 && sec <= 86400 * 366) {
                    simTargetMs = Date.now() + sec * 1000;
                }
            }
        }
        applyTestParam(testParam);

        if (simTargetMs === null) {
            const t0 = Date.now();
            fetch(window.location.pathname || '/', { method: 'HEAD', cache: 'no-store' })
                .then((res) => {
                    const hdr = res.headers && res.headers.get('date');
                    if (!hdr) return;
                    const serverMs = Date.parse(hdr);
                    if (!Number.isFinite(serverMs)) return;
                    const t1 = Date.now();
                    const localMid = (t0 + t1) / 2;
                    const delta = (serverMs + 500) - localMid;
                    if (Math.abs(delta) >= 2000 && Math.abs(delta) <= 300000) {
                        clockOffsetMs = delta;
                    }
                })
                .catch(() => {});
        }

        function getRemainingMs() {
            const target = simTargetMs !== null ? simTargetMs : BASE_TARGET_MS;
            const now = Date.now() + (simTargetMs !== null ? 0 : clockOffsetMs);
            return target - now;
        }

        const banner = document.createElement('section');
        banner.id = 'ny2027-banner';
        banner.className = 'ny2027-banner' + (isCompact ? ' is-compact' : '');
        banner.setAttribute('aria-label', 'Odpočet do roku 2027');

        banner.innerHTML = `
            <button type="button" class="ny2027-compact-btn" id="ny2027-compact-btn" title="Sbalit / rozbalit">${isCompact ? '+' : '−'}</button>
            <div class="ny2027-row">
                <div class="ny2027-head">
                    <span class="ny2027-eyebrow">
                        <span class="ny2027-live-dot"></span>
                        <span id="ny2027-eyebrow-text">LIVE ODPOČET · SILVESTR 2026</span>
                    </span>
                    <h2 class="ny2027-title" id="ny2027-title">Odpočet do roku 2027</h2>
                    <p class="ny2027-sub" id="ny2027-sub"></p>
                </div>
                <div class="ny2027-clock" id="ny2027-clock" role="timer" aria-live="off">
                    <div class="ny2027-unit is-hidden" id="ny2027-u-days">
                        <span class="ny2027-val" id="ny2027-days">00</span>
                        <span class="ny2027-lbl" id="ny2027-lbl-days">DNÍ</span>
                    </div>
                    <span class="ny2027-sep is-hidden" id="ny2027-sep-days">:</span>
                    <div class="ny2027-unit" id="ny2027-u-hours">
                        <span class="ny2027-val" id="ny2027-hours">00</span>
                        <span class="ny2027-lbl" id="ny2027-lbl-hours">HOD</span>
                    </div>
                    <span class="ny2027-sep">:</span>
                    <div class="ny2027-unit" id="ny2027-u-mins">
                        <span class="ny2027-val" id="ny2027-mins">00</span>
                        <span class="ny2027-lbl" id="ny2027-lbl-mins">MIN</span>
                    </div>
                    <span class="ny2027-sep">:</span>
                    <div class="ny2027-unit" id="ny2027-u-secs">
                        <span class="ny2027-val" id="ny2027-secs">00</span>
                        <span class="ny2027-lbl" id="ny2027-lbl-secs">SEK</span>
                    </div>
                </div>
            </div>
            <div class="ny2027-footer">
                <div class="ny2027-milestones" id="ny2027-milestones">
                    <span class="ny2027-ms-label" id="ny2027-ms-label">🎆 Ohňostroje:</span>
                    ${MILESTONES.map((m) => `
                        <button type="button" class="ny2027-chip" data-ms="${m.id}" id="ny2027-chip-${m.id}" title="Klikni pro náhled ohňostroje (${m.chipLabel})">
                            <span class="ny2027-chip-icon">🎆</span>
                            <span>${m.chipLabel}</span>
                            <span class="ny2027-chip-time">${m.timeLabel}</span>
                        </button>
                    `).join('')}
                </div>
                <div class="ny2027-actions">
                    <button type="button" class="ny2027-act-btn" id="ny2027-test-btn">🎆 Ohňostroj</button>
                    <button type="button" class="ny2027-act-btn is-ghost" id="ny2027-sfx-btn" title="Zvuk ohňostroje">${audio.enabled ? '🔊' : '🔇'}</button>
                </div>
            </div>
        `;

        const topBar = mainContent.querySelector('.top-bar');
        if (topBar && topBar.parentNode === mainContent) {
            topBar.insertAdjacentElement('afterend', banner);
        } else {
            mainContent.insertAdjacentElement('afterbegin', banner);
        }

        const toastEl = document.createElement('div');
        toastEl.className = 'ny2027-toast';
        toastEl.id = 'ny2027-toast';
        toastEl.innerHTML = `<div class="ny2027-toast-title" id="ny2027-toast-title"></div><div class="ny2027-toast-sub" id="ny2027-toast-sub"></div>`;
        document.body.appendChild(toastEl);

        const final10El = document.createElement('div');
        final10El.className = 'ny2027-final10';
        final10El.id = 'ny2027-final10';
        final10El.innerHTML = `<div class="ny2027-final10-num" id="ny2027-final10-num"></div>`;
        document.body.appendChild(final10El);

        const elEyebrow = document.getElementById('ny2027-eyebrow-text');
        const elTitle = document.getElementById('ny2027-title');
        const elSub = document.getElementById('ny2027-sub');
        const elUDays = document.getElementById('ny2027-u-days');
        const elSepDays = document.getElementById('ny2027-sep-days');
        const elDays = document.getElementById('ny2027-days');
        const elHours = document.getElementById('ny2027-hours');
        const elMins = document.getElementById('ny2027-mins');
        const elSecs = document.getElementById('ny2027-secs');
        const elLblDays = document.getElementById('ny2027-lbl-days');
        const elLblHours = document.getElementById('ny2027-lbl-hours');
        const elLblMins = document.getElementById('ny2027-lbl-mins');
        const elLblSecs = document.getElementById('ny2027-lbl-secs');
        const elMsLabel = document.getElementById('ny2027-ms-label');
        const elTestBtn = document.getElementById('ny2027-test-btn');
        const elSfxBtn = document.getElementById('ny2027-sfx-btn');
        const elCompactBtn = document.getElementById('ny2027-compact-btn');
        const elToastTitle = document.getElementById('ny2027-toast-title');
        const elToastSub = document.getElementById('ny2027-toast-sub');
        const elFinal10Num = document.getElementById('ny2027-final10-num');

        function showToast(titleText, subText, ms) {
            elToastTitle.textContent = titleText;
            elToastSub.textContent = subText;
            toastEl.classList.add('visible');
            if (toastTimer) clearTimeout(toastTimer);
            toastTimer = setTimeout(() => {
                toastEl.classList.remove('visible');
            }, ms || 7500);
        }

        function triggerShow(cfg, isPreview) {
            engine.startShow(cfg);
            const titleText = t(cfg.titleCs, cfg.titleEn);
            const subText = isPreview
                ? t(`Náhled efektu (${cfg.chipLabel || 'salva'}) — automatické spuštění zůstává aktivní.`, `Preview (${cfg.chipLabel || 'salvo'}) — scheduled auto-triggers remain active.`)
                : t(cfg.subCs, cfg.subEn);
            showToast(titleText, subText, cfg.id === '0m' && !isPreview ? 14000 : 7500);

            if (cfg.id && cfg.id !== 'demo') {
                currentFiringId = cfg.id;
                if (firingClearTimer) clearTimeout(firingClearTimer);
                firingClearTimer = setTimeout(() => {
                    if (currentFiringId === cfg.id) currentFiringId = null;
                }, cfg.durationMs);
            }
        }

        elTestBtn.addEventListener('click', () => {
            audio.ensureUnlocked();
            const remaining = getRemainingMs();
            if (remaining <= 0) {
                triggerShow(MILESTONES[3], true);
            } else {
                triggerShow(DEMO_SHOW, false);
            }
        });

        elSfxBtn.addEventListener('click', () => {
            audio.setEnabled(!audio.enabled);
            elSfxBtn.textContent = audio.enabled ? '🔊' : '🔇';
        });

        elCompactBtn.addEventListener('click', () => {
            isCompact = !isCompact;
            banner.classList.toggle('is-compact', isCompact);
            elCompactBtn.textContent = isCompact ? '+' : '−';
            try { localStorage.setItem(COMPACT_STORAGE_KEY, isCompact ? '1' : '0'); } catch (_) {}
        });

        MILESTONES.forEach((m) => {
            const chip = document.getElementById(`ny2027-chip-${m.id}`);
            if (!chip) return;
            chip.addEventListener('click', () => {
                audio.ensureUnlocked();
                triggerShow({ ...m, durationMs: Math.min(m.durationMs, 14000) }, true);
            });
        });

        function updateStaticLabels() {
            elLblDays.textContent = t('DNÍ', 'DAYS');
            elLblHours.textContent = t('HOD', 'HRS');
            elLblMins.textContent = t('MIN', 'MIN');
            elLblSecs.textContent = t('SEK', 'SEC');
            elMsLabel.textContent = t('🎆 Ohňostroje:', '🎆 Fireworks:');
            elTestBtn.textContent = getRemainingMs() <= 0
                ? t('🎆 Další salva!', '🎆 More Fireworks!')
                : t('🎆 Ohňostroj', '🎆 Fireworks');
            elSfxBtn.title = t('Zvuk ohňostroje', 'Fireworks sound');
            elCompactBtn.title = t('Sbalit / rozbalit', 'Collapse / expand');
        }

        function updateChips(remainingMs) {
            let nextId = null;
            for (let i = 0; i < MILESTONES.length; i++) {
                if (remainingMs > MILESTONES[i].thresholdMs) {
                    nextId = MILESTONES[i].id;
                    break;
                }
            }
            for (let i = 0; i < MILESTONES.length; i++) {
                const m = MILESTONES[i];
                const chip = document.getElementById(`ny2027-chip-${m.id}`);
                if (!chip) continue;
                const passed = remainingMs <= m.thresholdMs;
                const firing = currentFiringId === m.id && engine.isShowing();
                chip.classList.toggle('is-firing', firing);
                chip.classList.toggle('is-next', !firing && nextId === m.id);
                chip.classList.toggle('is-passed', !firing && passed);
                const iconSpan = chip.querySelector('.ny2027-chip-icon');
                if (iconSpan) {
                    iconSpan.textContent = firing ? '🔥' : (passed ? '✓' : (m.id === '0m' ? '🥂' : '🎆'));
                }
            }
            return nextId;
        }

        function checkMilestones(remainingMs) {
            const asc = [...MILESTONES].sort((a, b) => a.thresholdMs - b.thresholdMs);

            if (prevRemainingMs === null) {
                for (let i = 0; i < asc.length; i++) {
                    const m = asc[i];
                    if (remainingMs <= m.thresholdMs) {
                        firedAuto.add(m.id);
                        const elapsedSince = m.thresholdMs - remainingMs;
                        if (elapsedSince >= 0 && elapsedSince <= m.graceMs && (simTargetMs !== null || !readSessionFired(m.id))) {
                            if (simTargetMs === null) writeSessionFired(m.id);
                            triggerShow(m, false);
                            break;
                        }
                    }
                }
                for (let i = 0; i < asc.length; i++) {
                    if (remainingMs <= asc[i].thresholdMs) firedAuto.add(asc[i].id);
                }
            } else {
                for (let i = 0; i < asc.length; i++) {
                    const m = asc[i];
                    if (prevRemainingMs > m.thresholdMs && remainingMs <= m.thresholdMs) {
                        const elapsedSince = m.thresholdMs - remainingMs;
                        const maxWindow = Math.max(m.graceMs, 90 * 1000);
                        if (!firedAuto.has(m.id) && elapsedSince <= maxWindow) {
                            for (let j = i; j < asc.length; j++) {
                                if (remainingMs <= asc[j].thresholdMs) {
                                    firedAuto.add(asc[j].id);
                                    if (simTargetMs === null) writeSessionFired(asc[j].id);
                                }
                            }
                            triggerShow(m, false);
                            break;
                        }
                        firedAuto.add(m.id);
                    }
                }
            }
            prevRemainingMs = remainingMs;
        }

        function setTextIfChanged(el, val) {
            if (el && el.textContent !== val) el.textContent = val;
        }
        function setHtmlIfChanged(el, val) {
            if (el && el.innerHTML !== val) el.innerHTML = val;
        }

        function tick() {
            const remainingMs = getRemainingMs();
            checkMilestones(remainingMs);
            const nextId = updateChips(remainingMs);

            if (remainingMs <= 0) {
                const elapsedSec = Math.floor(Math.abs(remainingMs) / 1000);
                const d = Math.floor(elapsedSec / 86400);
                const h = Math.floor((elapsedSec % 86400) / 3600);
                const m = Math.floor((elapsedSec % 3600) / 60);
                const s = elapsedSec % 60;

                banner.classList.add('is-celebrating');
                banner.classList.remove('is-final-minute');
                final10El.classList.remove('active');
                lastFinal10Sec = null;

                setTextIfChanged(elEyebrow, t('🥂 VÍTEJ V ROCE 2027 · ARGAN.FUN', '🥂 WELCOME TO 2027 · ARGAN.FUN'));
                setTextIfChanged(elTitle, t('🎉 Šťastný nový rok 2027! 🎆', '🎉 Happy New Year 2027! 🎆'));
                setHtmlIfChanged(elSub, t(
                    `Rok <strong>2027</strong> právě běží! Užívej hry na argan.fun a odpal si kdykoli další salvu.`,
                    `<strong>2027</strong> is here! Enjoy games on argan.fun and launch extra fireworks anytime.`
                ));

                elUDays.classList.toggle('is-hidden', d <= 0);
                elSepDays.classList.toggle('is-hidden', d <= 0);
                setTextIfChanged(elDays, pad2(d));
                setTextIfChanged(elHours, pad2(h));
                setTextIfChanged(elMins, pad2(m));
                setTextIfChanged(elSecs, pad2(s));
                setTextIfChanged(elTestBtn, t('🎆 Další salva!', '🎆 More Fireworks!'));
                return;
            }

            banner.classList.remove('is-celebrating');
            const isFinalMin = remainingMs < 60000;
            banner.classList.toggle('is-final-minute', isFinalMin);

            let d, h, m, sText;
            if (isFinalMin) {
                d = 0;
                h = 0;
                m = 0;
                const floorSec = Math.floor(remainingMs / 1000);
                const tenths = Math.floor((remainingMs % 1000) / 100);
                sText = `${pad2(floorSec)}.${tenths}`;
            } else {
                const totalSec = Math.ceil(remainingMs / 1000);
                d = Math.floor(totalSec / 86400);
                h = Math.floor((totalSec % 86400) / 3600);
                m = Math.floor((totalSec % 3600) / 60);
                sText = pad2(totalSec % 60);
            }

            elUDays.classList.toggle('is-hidden', d <= 0);
            elSepDays.classList.toggle('is-hidden', d <= 0);
            setTextIfChanged(elDays, pad2(d));
            setTextIfChanged(elHours, pad2(h));
            setTextIfChanged(elMins, pad2(m));
            setTextIfChanged(elSecs, sText);

            setTextIfChanged(elEyebrow, t('LIVE ODPOČET · SILVESTR 2026', 'LIVE COUNTDOWN · NEW YEAR’S EVE'));
            setTextIfChanged(elTitle, t('Odpočet do roku 2027', 'Countdown to 2027'));

            const nextMs = MILESTONES.find((item) => item.id === nextId);
            if (currentFiringId && engine.isShowing()) {
                const cur = MILESTONES.find((item) => item.id === currentFiringId);
                setHtmlIfChanged(elSub, cur
                    ? `<strong>${t(cur.titleCs, cur.titleEn)}</strong>`
                    : t('Ohňostroj právě probíhá!', 'Fireworks show is live!'));
            } else if (nextMs) {
                setHtmlIfChanged(elSub, t(
                    `Další automatický ohňostroj: <strong>${nextMs.chipLabel} před půlnocí (${nextMs.timeLabel})</strong>`,
                    `Next auto fireworks: <strong>${nextMs.chipLabel} to midnight (${nextMs.timeLabel})</strong>`
                ));
            } else {
                setHtmlIfChanged(elSub, t(
                    `Připrav se na <strong>půlnoční ohňostroj 2027</strong>!`,
                    `Get ready for the <strong>2027 midnight fireworks</strong>!`
                ));
            }

            if (remainingMs <= 10000 && remainingMs > 0) {
                const secInt = Math.ceil(remainingMs / 1000);
                if (secInt !== lastFinal10Sec && secInt >= 1 && secInt <= 10) {
                    lastFinal10Sec = secInt;
                    elFinal10Num.textContent = String(secInt);
                    elFinal10Num.style.animation = 'none';
                    void elFinal10Num.offsetWidth;
                    elFinal10Num.style.animation = '';
                }
                final10El.classList.add('active');
            } else {
                final10El.classList.remove('active');
                lastFinal10Sec = null;
            }
        }

        updateStaticLabels();
        tick();

        const intervalId = setInterval(tick, 100);
        window.addEventListener('arganLangChanged', () => {
            updateStaticLabels();
            tick();
        });
        document.addEventListener('visibilitychange', () => {
            if (!document.hidden) tick();
        });

        window.ArganNY2027 = {
            milestones: MILESTONES.map((m) => ({ id: m.id, minutes: m.minutes, timeLabel: m.timeLabel })),
            getRemainingMs,
            getState: () => ({
                remainingMs: getRemainingMs(),
                isShowing: engine.isShowing(),
                currentFiringId,
                firedAuto: Array.from(firedAuto),
                rockets: engine.rockets.length,
                particles: engine.particles.length
            }),
            launchShow: (id) => {
                const found = MILESTONES.find((m) => m.id === id) || DEMO_SHOW;
                triggerShow(found, id !== 'demo' && getRemainingMs() > found.thresholdMs);
                return found.id;
            },
            setSimulatedRemainingSeconds: (sec) => {
                firedAuto.clear();
                prevRemainingMs = null;
                currentFiringId = null;
                engine.stopShow();
                simTargetMs = sec === null ? null : Date.now() + Number(sec) * 1000;
                tick();
                return getRemainingMs();
            },
            destroy: () => {
                clearInterval(intervalId);
                engine.stopShow();
            }
        };
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initNY2027, { once: true });
    } else {
        initNY2027();
    }
})();
