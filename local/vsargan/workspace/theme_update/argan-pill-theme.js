/**
 * Argan Pill Design System & Theme Studio (argan.fun)
 * Default palette: #000000 (bg) / #E5DED4 (text) / #1B03A3 (accent)
 * - Full-site theming (surfaces, nav, cards, tables, code, modals, inputs, pills, tabs)
 * - Free Admin-Made presets including OG "Argan Legacy" neon
 * - Account-unlocked Surface Styles: glass | neon | claymorphism | solid
 * - ULTRA Custom Theme Studio (custom bg/text/accent/radius + surface)
 * - Server-side account sync via /api/user/themes (with instant localStorage cache)
 */
(function () {
    'use strict';
    if (window.__ARGAN_PILL_THEME_LOADED__) return;
    window.__ARGAN_PILL_THEME_LOADED__ = true;

    const STORAGE_ACTIVE = 'argan_pill_theme_active_v1';
    const STORAGE_SURFACE = 'argan_pill_theme_surface_v1';
    const STORAGE_CUSTOM = 'argan_pill_theme_custom_v1';
    const STYLE_ID = 'argan-pill-theme-style';
    const MODAL_ID = 'argan-theme-studio-modal';
    const API_BASE = '/api/user/themes';

    let serverSyncState = 'checking'; // 'synced' | 'login_required' | 'unavailable' | 'checking'
    let serverIsUltra = null;
    let serverLoggedIn = null;

    const SURFACE_STYLES = [
        { id: 'glass', name: 'Liquid Glass', icon: '🫧', desc: 'Průsvitné sklo, blur a jemný lesk' },
        { id: 'neon', name: 'Neon', icon: '⚡', desc: 'Ostré neonové hrany a záře' },
        { id: 'claymorphism', name: 'Claymorphism', icon: '🧊', desc: 'Měkké 3D nafouklé plochy a stíny' },
        { id: 'solid', name: 'Solid Color', icon: '⬛', desc: 'Ploché jednolité barvy bez efektů' }
    ];

    const ADMIN_PRESETS = [
        {
            id: 'argan-default',
            name: 'Argan Default',
            desc: 'OLED černá, teplý krém & hluboká indigo',
            bg: '#000000',
            text: '#E5DED4',
            accent: '#1B03A3',
            accent2: '#4B32E8',
            surface: 'glass',
            radius: 'pill',
            badge: 'DEFAULT · FREE'
        },
        {
            id: 'argan-legacy',
            name: 'Argan Legacy',
            desc: 'OG argan.fun s cyan, magenta & purple neony',
            bg: '#050510',
            text: '#F2FAFF',
            accent: '#00F0FF',
            accent2: '#FF007F',
            accent3: '#9D4EDD',
            surface: 'neon',
            radius: 'pill',
            badge: 'OG NEON · FREE'
        },
        {
            id: 'obsidian-acid',
            name: 'Obsidian Acid',
            desc: 'Tmavý smaragd a čisté sklo',
            bg: '#000000',
            text: '#E8F5E9',
            accent: '#0E7A3E',
            accent2: '#39FF14',
            surface: 'glass',
            radius: 'pill',
            badge: 'ADMIN · FREE'
        },
        {
            id: 'cyber-cyan',
            name: 'Cyber Cyan',
            desc: 'Klasický argan cyan na černé',
            bg: '#000000',
            text: '#E6FAFF',
            accent: '#007C9E',
            accent2: '#00F0FF',
            surface: 'glass',
            radius: 'pill',
            badge: 'ADMIN · FREE'
        },
        {
            id: 'velvet-rose',
            name: 'Velvet Rose',
            desc: 'Královská magenta & teplý perleťový text',
            bg: '#000000',
            text: '#F5E6EE',
            accent: '#9E0256',
            accent2: '#FF007F',
            surface: 'glass',
            radius: 'pill',
            badge: 'ADMIN · FREE'
        },
        {
            id: 'amber-noir',
            name: 'Amber Noir',
            desc: 'Noční jantar & pískový tón',
            bg: '#000000',
            text: '#F5EFE2',
            accent: '#A85605',
            accent2: '#FFBE0B',
            surface: 'glass',
            radius: 'pill',
            badge: 'ADMIN · FREE'
        },
        {
            id: 'arctic-slate',
            name: 'Arctic Slate',
            desc: 'Minimalistický tmavý grafit',
            bg: '#06080D',
            text: '#E5E7EB',
            accent: '#374151',
            accent2: '#94A3B8',
            surface: 'solid',
            radius: 'pill',
            badge: 'ADMIN · FREE'
        }
    ];

    function isGamePage() {
        const p = (window.location.pathname || '').toLowerCase();
        return p.includes('/hry/') || p.endsWith('/hry.html') || p.endsWith('/scroll-games.html');
    }

    function isValidHex(h) {
        return /^#[0-9a-fA-F]{6}$/.test(String(h || '').trim());
    }

    function hexToRgb(hex) {
        const h = isValidHex(hex) ? hex.slice(1) : '000000';
        return {
            r: parseInt(h.slice(0, 2), 16),
            g: parseInt(h.slice(2, 4), 16),
            b: parseInt(h.slice(4, 6), 16)
        };
    }

    function mixHex(a, b, t) {
        const c1 = hexToRgb(a);
        const c2 = hexToRgb(b);
        const m = (x, y) => Math.round(x + (y - x) * t);
        const toH = (n) => Math.max(0, Math.min(255, n)).toString(16).padStart(2, '0');
        return `#${toH(m(c1.r, c2.r))}${toH(m(c1.g, c2.g))}${toH(m(c1.b, c2.b))}`;
    }

    function rgba(hex, alpha) {
        const { r, g, b } = hexToRgb(hex);
        return `rgba(${r}, ${g}, ${b}, ${alpha})`;
    }

    function isLoggedInUser() {
        if (serverLoggedIn === true) return true;
        try {
            const u = JSON.parse(localStorage.getItem('argan_user') || 'null');
            return Boolean(u && (u.id || u.username));
        } catch (_) {
            return false;
        }
    }

    function isUltraUser() {
        if (serverIsUltra === true) return true;
        try {
            const u = JSON.parse(localStorage.getItem('argan_user') || 'null');
            if (!u) return false;
            const tier = String(u.subscription || u.tier || '').toLowerCase();
            return tier === 'ultra' || Boolean(u.is_admin) || String(u.role || '').toLowerCase() === 'admin';
        } catch (_) {
            return false;
        }
    }

    function syncBadgeText() {
        if (serverSyncState === 'synced') return '☁ Synchronizováno s účtem';
        if (serverSyncState === 'login_required') return '💾 Lokální cache (pro sync se přihlas)';
        if (serverSyncState === 'unavailable') return 'ℹ️ Lokální cache (čeká na nasazení backend patche)';
        return '⏳ Kontroluji účet…';
    }

    function getCustomStyles() {
        try {
            const raw = JSON.parse(localStorage.getItem(STORAGE_CUSTOM) || '[]');
            if (!Array.isArray(raw)) return [];
            return raw.filter(s => s && s.id && isValidHex(s.bg) && isValidHex(s.text) && isValidHex(s.accent));
        } catch (_) {
            return [];
        }
    }

    function saveCustomStylesList(list) {
        try { localStorage.setItem(STORAGE_CUSTOM, JSON.stringify(list)); } catch (_) {}
    }

    function getActiveId() {
        try { return localStorage.getItem(STORAGE_ACTIVE) || 'argan-default'; } catch (_) { return 'argan-default'; }
    }

    function getSavedSurface() {
        try {
            const s = (localStorage.getItem(STORAGE_SURFACE) || '').toLowerCase();
            return ['glass', 'neon', 'claymorphism', 'solid'].includes(s) ? s : '';
        } catch (_) {
            return '';
        }
    }

    function resolveTheme(id) {
        const target = String(id || getActiveId() || 'argan-default');
        const preset = ADMIN_PRESETS.find(p => p.id === target);
        if (preset) return preset;
        if (isUltraUser()) {
            const custom = getCustomStyles().find(c => c.id === target);
            if (custom) return custom;
        }
        return ADMIN_PRESETS[0];
    }

    function getEffectiveSurface(theme) {
        if (isLoggedInUser()) {
            const saved = getSavedSurface();
            if (saved) return saved;
        }
        return (theme && ['glass', 'neon', 'claymorphism', 'solid'].includes(theme.surface)) ? theme.surface : 'glass';
    }

    async function loadFromServer() {
        try {
            const res = await fetch(API_BASE, { credentials: 'same-origin', cache: 'no-store' });
            if (res.status === 404) {
                serverSyncState = 'unavailable';
                refreshAllStudios();
                return;
            }
            if (res.status === 401 || res.status === 403) {
                serverSyncState = 'login_required';
                serverLoggedIn = false;
                serverIsUltra = false;
                refreshAllStudios();
                return;
            }
            if (!res.ok) {
                serverSyncState = 'unavailable';
                refreshAllStudios();
                return;
            }
            const data = await res.json();
            if (data && data.ok) {
                serverSyncState = 'synced';
                serverLoggedIn = true;
                serverIsUltra = Boolean(data.is_ultra);
                if (Array.isArray(data.custom_themes)) {
                    saveCustomStylesList(data.custom_themes.filter(s => s && s.id && isValidHex(s.bg) && isValidHex(s.text) && isValidHex(s.accent)));
                }
                if (data.active_theme_id) {
                    try { localStorage.setItem(STORAGE_ACTIVE, data.active_theme_id); } catch (_) {}
                }
                if (data.surface_style && ['glass', 'neon', 'claymorphism', 'solid'].includes(data.surface_style)) {
                    try { localStorage.setItem(STORAGE_SURFACE, data.surface_style); } catch (_) {}
                }
                applyTheme(getActiveId());
                refreshAllStudios();
            }
        } catch (_) {
            serverSyncState = 'unavailable';
            refreshAllStudios();
        }
    }

    function buildCss(theme) {
        const bg = isValidHex(theme.bg) ? theme.bg : '#000000';
        const text = isValidHex(theme.text) ? theme.text : '#E5DED4';
        const accent = isValidHex(theme.accent) ? theme.accent : '#1B03A3';
        const accent2 = isValidHex(theme.accent2) ? theme.accent2 : mixHex(accent, '#FFFFFF', 0.2);
        const accent3 = isValidHex(theme.accent3) ? theme.accent3 : accent2;
        const surfaceMode = getEffectiveSurface(theme);
        const isLegacy = theme.id === 'argan-legacy';
        const accentBright = isLegacy ? '#00F0FF' : mixHex(accent, text, 0.42);
        const accentHover = isLegacy ? '#33F4FF' : mixHex(accent, '#FFFFFF', 0.16);
        const muted = rgba(text, 0.72);
        const borderSoft = rgba(text, 0.16);
        const borderAccent = rgba(accentBright, surfaceMode === 'neon' ? 0.78 : 0.56);

        const rPill = theme.radius === 'sharp' ? '10px' : (theme.radius === 'soft' ? '16px' : '999px');
        const rCard = surfaceMode === 'claymorphism'
            ? '28px'
            : (theme.radius === 'sharp' ? '12px' : (theme.radius === 'soft' ? '18px' : '24px'));

        // Surface mode tokens
        let bgImage = `radial-gradient(circle at 14% 18%, ${rgba(accent, 0.22)}, transparent 38%), radial-gradient(circle at 86% 82%, ${rgba(accent2, 0.16)}, transparent 38%)`;
        let cardBg = rgba(mixHex(bg, text, 0.055), 0.72);
        let cardBorder = `1px solid ${borderSoft}`;
        let cardShadow = `inset 0 1px 0 ${rgba(text, 0.12)}, 0 12px 30px rgba(0, 0, 0, 0.48)`;
        let cardBlur = 'blur(22px) saturate(160%)';
        let sideBg = rgba(bg, 0.74);
        let sideBlur = 'blur(24px) saturate(160%)';
        let logoShadow = `0 0 16px ${rgba(accent, 0.68)}`;
        let activeNavBg = `linear-gradient(135deg, ${rgba(accent, 0.78)}, ${rgba(accent2, 0.45)})`;
        let activeNavShadow = `inset 0 1px 0 rgba(255,255,255,0.22), 0 6px 20px ${rgba(accent, 0.36)}`;
        let btnPrimaryText = isLegacy ? '#02060d' : text;
        let btnPrimaryBg = isLegacy
            ? `linear-gradient(90deg, ${accent}, ${accent3})`
            : `linear-gradient(135deg, ${accent}, ${accentHover})`;
        let btnPrimaryShadow = `inset 0 1px 0 rgba(255,255,255,0.24), 0 6px 22px ${rgba(accent, 0.44)}`;
        let hoverBorder = borderAccent;
        let hoverShadow = `0 0 24px ${rgba(accent, 0.36)}, inset 0 1px 0 ${rgba(text, 0.16)}`;
        let inputBg = rgba(text, 0.055);
        let inputBorder = `1px solid ${borderSoft}`;
        let inputShadow = 'none';

        if (surfaceMode === 'neon') {
            bgImage = isLegacy
                ? `radial-gradient(circle at 15% 45%, rgba(157, 78, 221, 0.22), transparent 34%), radial-gradient(circle at 85% 28%, rgba(0, 240, 255, 0.20), transparent 34%), radial-gradient(circle at 60% 85%, rgba(255, 0, 127, 0.14), transparent 36%)`
                : `radial-gradient(circle at 15% 25%, ${rgba(accent, 0.28)}, transparent 36%), radial-gradient(circle at 85% 75%, ${rgba(accent2, 0.24)}, transparent 36%)`;
            cardBg = rgba(mixHex(bg, '#000000', 0.15), 0.92);
            cardBorder = `1.5px solid ${rgba(accentBright, 0.65)}`;
            cardShadow = `0 0 18px ${rgba(accent, 0.35)}, inset 0 0 14px ${rgba(accent, 0.10)}`;
            cardBlur = 'none';
            sideBg = rgba(bg, 0.94);
            sideBlur = 'blur(8px)';
            logoShadow = `0 0 12px ${accentBright}, 0 0 28px ${rgba(accent2, 0.65)}`;
            activeNavBg = `linear-gradient(135deg, ${rgba(accent, 0.28)}, ${rgba(accent2, 0.22)})`;
            activeNavShadow = `0 0 18px ${rgba(accentBright, 0.52)}, inset 0 0 10px ${rgba(accentBright, 0.25)}`;
            btnPrimaryShadow = `0 0 22px ${rgba(accentBright, 0.58)}, 0 0 40px ${rgba(accent2, 0.28)}`;
            hoverBorder = accent2;
            hoverShadow = `0 0 26px ${rgba(accentBright, 0.52)}, 0 0 14px ${rgba(accent2, 0.42)}`;
            inputBg = rgba(bg, 0.95);
            inputBorder = `1.5px solid ${rgba(accentBright, 0.5)}`;
            inputShadow = `0 0 10px ${rgba(accent, 0.2)}`;
        } else if (surfaceMode === 'claymorphism') {
            const clayBase = mixHex(bg, text, 0.11);
            const clayLight = mixHex(clayBase, '#FFFFFF', 0.12);
            const clayDark = mixHex(bg, '#000000', 0.45);
            bgImage = `radial-gradient(circle at 20% 15%, ${rgba(accent, 0.24)}, transparent 45%), radial-gradient(circle at 80% 85%, ${rgba(accent2, 0.18)}, transparent 45%)`;
            cardBg = `linear-gradient(145deg, ${clayLight}, ${clayBase})`;
            cardBorder = `1.5px solid ${rgba(text, 0.18)}`;
            cardShadow = `10px 14px 28px ${rgba(clayDark, 0.85)}, -4px -4px 14px ${rgba(text, 0.05)}, inset 0 4px 10px ${rgba('#FFFFFF', 0.14)}, inset 0 -6px 14px ${rgba(clayDark, 0.55)}`;
            cardBlur = 'none';
            sideBg = `linear-gradient(180deg, ${clayBase}, ${mixHex(bg, text, 0.06)})`;
            sideBlur = 'none';
            logoShadow = `0 4px 14px ${rgba(accent, 0.6)}`;
            activeNavBg = `linear-gradient(145deg, ${mixHex(accent, '#FFFFFF', 0.14)}, ${accent})`;
            activeNavShadow = `6px 8px 18px rgba(0,0,0,0.6), inset 0 3px 6px rgba(255,255,255,0.28), inset 0 -4px 8px rgba(0,0,0,0.35)`;
            btnPrimaryShadow = `6px 8px 18px rgba(0,0,0,0.55), inset 0 3px 7px rgba(255,255,255,0.32), inset 0 -4px 8px rgba(0,0,0,0.32)`;
            hoverBorder = rgba(accentBright, 0.72);
            hoverShadow = `12px 18px 34px rgba(0,0,0,0.85), inset 0 4px 12px rgba(255,255,255,0.18), 0 0 20px ${rgba(accent, 0.28)}`;
            inputBg = mixHex(bg, text, 0.07);
            inputBorder = `1px solid ${rgba(text, 0.14)}`;
            inputShadow = `inset 3px 4px 8px rgba(0,0,0,0.52), inset -2px -2px 6px ${rgba(text, 0.05)}`;
        } else if (surfaceMode === 'solid') {
            bgImage = 'none';
            cardBg = mixHex(bg, text, 0.06);
            cardBorder = `1px solid ${rgba(text, 0.2)}`;
            cardShadow = 'none';
            cardBlur = 'none';
            sideBg = mixHex(bg, text, 0.04);
            sideBlur = 'none';
            logoShadow = 'none';
            activeNavBg = accent;
            activeNavShadow = 'none';
            btnPrimaryBg = accent;
            btnPrimaryShadow = 'none';
            hoverBorder = accentBright;
            hoverShadow = 'none';
            inputBg = mixHex(bg, text, 0.04);
            inputBorder = `1px solid ${rgba(text, 0.24)}`;
            inputShadow = 'none';
        }

        const linkColor = isLegacy ? '#00F0FF' : accentBright;

        return `
        :root {
            --ag-bg: ${bg};
            --ag-text: ${text};
            --ag-muted: ${muted};
            --ag-accent: ${accent};
            --ag-accent2: ${accent2};
            --ag-accent-bright: ${accentBright};
            --ag-accent-hover: ${accentHover};
            --ag-border: ${borderSoft};
            --ag-border-accent: ${borderAccent};
            --ag-pill-radius: ${rPill};
            --ag-card-radius: ${rCard};

            --bg-color: ${bg} !important;
            --bg-dark: ${bg} !important;
            --bg-panel: ${cardBg} !important;
            --bg-card: ${cardBg} !important;
            --bg-input: ${inputBg} !important;
            --glass-bg: ${cardBg} !important;
            --glass-border: ${borderSoft} !important;
            --border: ${borderSoft} !important;
            --cyan: ${accentBright} !important;
            --purple: ${accent3} !important;
            --pink: ${accent2} !important;
            --acid: ${accentBright} !important;
            --accent: ${accent} !important;
        }

        html, body {
            background-color: ${bg} !important;
            color: ${text} !important;
        }
        body {
            background-image: ${bgImage} !important;
            background-attachment: fixed !important;
        }
        a { color: ${linkColor}; }

        /* Full-site scrollbar theming */
        ::-webkit-scrollbar { width: 9px; height: 9px; }
        ::-webkit-scrollbar-track { background: ${bg}; }
        ::-webkit-scrollbar-thumb { background: ${rgba(accentBright, 0.4)}; border-radius: 999px; }
        ::-webkit-scrollbar-thumb:hover { background: ${accentBright}; }

        /* Sidebar */
        .sidebar {
            background: ${sideBg} !important;
            border-right: 1px solid ${surfaceMode === 'neon' ? rgba(accentBright, 0.45) : borderSoft} !important;
            backdrop-filter: ${sideBlur} !important;
            -webkit-backdrop-filter: ${sideBlur} !important;
        }
        .logo {
            color: ${isLegacy ? '#00F0FF' : text} !important;
            text-shadow: ${logoShadow} !important;
        }
        .nav-links a {
            color: ${muted} !important;
            border-radius: ${rPill} !important;
            border: 1px solid transparent !important;
            transition: all 0.22s cubic-bezier(0.22, 1, 0.36, 1) !important;
        }
        .nav-links a:hover {
            color: ${text} !important;
            background: ${rgba(text, 0.08)} !important;
            border-color: ${surfaceMode === 'neon' ? rgba(accentBright, 0.65) : borderSoft} !important;
            box-shadow: ${surfaceMode === 'neon' ? `0 0 14px ${rgba(accentBright, 0.38)}` : 'none'} !important;
        }
        .nav-links a.active {
            color: ${isLegacy ? '#00F0FF' : text} !important;
            background: ${activeNavBg} !important;
            border: 1px solid ${rgba(accentBright, 0.72)} !important;
            border-left: 1px solid ${rgba(accentBright, 0.72)} !important;
            border-radius: ${rPill} !important;
            box-shadow: ${activeNavShadow} !important;
        }

        /* All cards, panels, boxes, modals, notices */
        .card, .panel, .game-card, .artifact-card, .publish-card, .kpi-card,
        .chart-card, .table-card, .sub-card, .auth-card, .modal-box, .sub-panel,
        .repo-card, .rbx-card, .rbx-hero, .sidebar-user, .fallback-notice,
        .upload-box, .viewer-box, .empty-state, .channel-bar, .file-list,
        .audit-box, .info-kv, .search-box, .reaction-box, .touch-pad {
            background: ${cardBg} !important;
            border: ${cardBorder} !important;
            border-radius: ${rCard} !important;
            box-shadow: ${cardShadow} !important;
            backdrop-filter: ${cardBlur} !important;
            -webkit-backdrop-filter: ${cardBlur} !important;
            color: ${text} !important;
        }
        .artifact-card.featured, .artifact-card:hover, .game-card:hover, .card:hover {
            border-color: ${hoverBorder} !important;
            box-shadow: ${hoverShadow} !important;
        }

        /* Tables, code, pre, setting rows */
        table { border-color: ${borderSoft} !important; color: ${text} !important; }
        th { background: ${rgba(accent, 0.18)} !important; color: ${text} !important; border-color: ${borderSoft} !important; }
        td, .setting-row { border-color: ${rgba(text, 0.1)} !important; color: ${text} !important; }
        pre, code {
            background: ${rgba(mixHex(bg, '#000000', 0.2), 0.78)} !important;
            border: 1px solid ${borderSoft} !important;
            color: ${isLegacy ? '#9cf8ff' : text} !important;
            border-radius: 12px !important;
        }
        code { padding: 0.08rem 0.35rem; }

        /* Buttons, pills, badges, tabs */
        .btn, .btn-launch, .btn-submit, .btn-ext, .viewer-btn, .upload-cta-btn,
        .cat-pill, .pill, .api-status-pill, .src-badge, .sec-badge, .sandbox-pill,
        .sidebar-lang-btn, .channel-mode-btn, .tab-btn, .rbx-tab, .mini-btn,
        .artifact-tag, .user-tier, .ag-pill-btn {
            border-radius: ${rPill} !important;
        }
        .btn.primary, .btn-launch, .btn-submit, .upload-cta-btn, .ag-pill-btn.primary {
            background: ${btnPrimaryBg} !important;
            color: ${btnPrimaryText} !important;
            border: 1px solid ${rgba(accentBright, surfaceMode === 'neon' ? 0.85 : 0.3)} !important;
            box-shadow: ${btnPrimaryShadow} !important;
        }
        .btn:not(.primary):not(.pink):not(.amber), .viewer-btn:not(.close), .cat-pill, .sidebar-lang-btn {
            border: 1px solid ${surfaceMode === 'neon' ? rgba(accentBright, 0.5) : borderSoft} !important;
            color: ${text} !important;
            background: ${rgba(text, 0.06)} !important;
        }
        .cat-pill.active, .sidebar-lang-btn.active, .channel-mode-btn.active {
            background: ${accent} !important;
            border-color: ${rgba(accentBright, 0.85)} !important;
            color: ${btnPrimaryText} !important;
            box-shadow: ${surfaceMode === 'solid' ? 'none' : `0 0 16px ${rgba(accent, 0.5)}`} !important;
        }

        /* Inputs, selects, textareas */
        input:not([type="checkbox"]):not([type="radio"]):not([type="range"]):not([type="color"]),
        select,
        .catalog-input, .catalog-select, .form-input, .form-select, .rbx-input, .rbx-select {
            border-radius: ${rPill} !important;
            border: ${inputBorder} !important;
            background: ${inputBg} !important;
            box-shadow: ${inputShadow} !important;
            color: ${text} !important;
        }
        textarea, .form-textarea, .rbx-textarea {
            border-radius: ${surfaceMode === 'claymorphism' ? '22px' : '18px'} !important;
            border: ${inputBorder} !important;
            background: ${inputBg} !important;
            box-shadow: ${inputShadow} !important;
            color: ${text} !important;
        }
        input:focus, select:focus, textarea:focus {
            border-color: ${accentBright} !important;
            box-shadow: 0 0 0 3px ${rgba(accent, 0.3)} !important;
        }
        .file-drop {
            border-radius: ${rCard} !important;
            border: 2px dashed ${rgba(accentBright, 0.55)} !important;
            background: ${rgba(text, 0.035)} !important;
        }

        /* Artifacts Apple 3-tab segmented control */
        .apple-tabs {
            background: ${surfaceMode === 'solid' ? mixHex(bg, text, 0.08) : rgba(text, 0.065)} !important;
            border: ${surfaceMode === 'neon' ? `1.5px solid ${rgba(accentBright, 0.55)}` : `1px solid ${borderSoft}`} !important;
            border-radius: ${rPill} !important;
            box-shadow: ${surfaceMode === 'claymorphism' ? cardShadow : 'none'} !important;
        }
        .apple-tab-indicator {
            background: ${btnPrimaryBg} !important;
            border: 1px solid ${rgba('#FFFFFF', 0.25)} !important;
            box-shadow: ${btnPrimaryShadow} !important;
        }
        .apple-tabs[data-active="user"] .apple-tab-indicator,
        .apple-tabs[data-active="publish"] .apple-tab-indicator {
            background: ${isLegacy ? `linear-gradient(90deg, ${accent2}, ${accent3})` : btnPrimaryBg} !important;
            border-color: ${rgba('#FFFFFF', 0.28)} !important;
        }
        .apple-tab { color: ${muted} !important; border-radius: ${rPill} !important; }
        .apple-tab.active { color: ${btnPrimaryText} !important; text-shadow: none !important; }

        /* Headings, dividers */
        h1, h2, h3, .header-title, .card h2, .artifact-title, .publish-head h2 {
            color: ${text} !important;
        }
        h1 span, .header-title span {
            color: ${accentBright} !important;
            text-shadow: ${surfaceMode === 'neon' ? `0 0 16px ${rgba(accentBright, 0.65)}` : 'none'} !important;
        }
        p, .header-lead, .artifact-desc, .publish-sub, .artifact-meta { color: ${muted} !important; }
        .top-bar, .header-title { border-bottom-color: ${surfaceMode === 'neon' ? rgba(accentBright, 0.4) : borderSoft} !important; }

        /* Sidebar trigger pill */
        .ag-style-trigger {
            margin: 0.65rem 1.2rem 0;
            padding: 0.55rem 0.95rem;
            border-radius: 999px;
            border: 1px solid ${surfaceMode === 'neon' ? rgba(accentBright, 0.6) : borderSoft};
            background: ${rgba(text, 0.06)};
            color: ${text};
            font-family: 'Orbitron', sans-serif;
            font-size: 0.74rem;
            font-weight: 700;
            cursor: pointer;
            display: flex;
            align-items: center;
            justify-content: center;
            gap: 0.45rem;
            transition: all 0.2s;
            flex-shrink: 0;
        }
        .ag-style-trigger:hover {
            background: ${accent};
            color: ${btnPrimaryText};
            border-color: ${rgba(accentBright, 0.8)};
            box-shadow: ${surfaceMode === 'solid' ? 'none' : `0 0 18px ${rgba(accent, 0.45)}`};
        }

        /* Theme Studio UI */
        .ag-studio-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(185px, 1fr)); gap: 0.72rem; margin-top: 0.75rem; }
        .ag-surface-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 0.65rem; margin-top: 0.65rem; }
        .ag-preset-card {
            display: flex; flex-direction: column; gap: 0.4rem; padding: 0.88rem 0.98rem;
            border-radius: 20px; border: 1.5px solid ${borderSoft};
            background: ${rgba(text, 0.04)}; color: ${text};
            cursor: pointer; text-align: left; transition: all 0.2s cubic-bezier(0.22, 1, 0.36, 1);
        }
        .ag-preset-card:hover { transform: translateY(-2px); border-color: ${accentBright}; }
        .ag-preset-card.active {
            border-color: ${accentBright};
            box-shadow: ${surfaceMode === 'solid' ? 'none' : `0 0 18px ${rgba(accent, 0.48)}, inset 0 1px 0 ${rgba(text, 0.2)}`};
            background: ${rgba(accent, 0.22)};
        }
        .ag-swatches { display: flex; gap: 6px; align-items: center; }
        .ag-swatch { width: 20px; height: 20px; border-radius: 999px; border: 1.5px solid rgba(255,255,255,0.3); flex-shrink: 0; }
        .ag-preset-name { font-family: 'Orbitron', sans-serif; font-size: 0.8rem; font-weight: 800; color: ${text}; }
        .ag-preset-desc { font-size: 0.8rem; color: ${muted}; line-height: 1.25; }
        .ag-badge {
            display: inline-block; width: fit-content; font-family: 'Orbitron', monospace;
            font-size: 0.58rem; font-weight: 800; padding: 0.14rem 0.5rem;
            border-radius: 999px; border: 1px solid ${borderSoft}; color: ${muted};
        }
        .ag-section-box {
            margin-top: 1.2rem; padding: 1.1rem 1.2rem; border-radius: 22px;
            border: 1px solid ${borderSoft}; background: ${rgba(text, 0.03)};
        }
        .ag-ultra-head { display: flex; justify-content: space-between; align-items: center; gap: 0.6rem; flex-wrap: wrap; margin-bottom: 0.6rem; }
        .ag-ultra-pill {
            font-family: 'Orbitron', monospace; font-size: 0.62rem; font-weight: 900;
            padding: 0.2rem 0.65rem; border-radius: 999px;
            background: linear-gradient(90deg, ${accent}, ${accent2}); color: ${btnPrimaryText};
        }
        .ag-color-row { display: grid; grid-template-columns: repeat(auto-fit, minmax(135px, 1fr)); gap: 0.65rem; margin: 0.7rem 0; }
        .ag-color-field label { display: block; font-family: 'Orbitron', monospace; font-size: 0.64rem; color: ${muted}; margin-bottom: 0.28rem; }
        .ag-color-field input[type="color"] { width: 100%; height: 40px; border-radius: 999px; border: 1px solid ${borderSoft}; background: transparent; cursor: pointer; padding: 2px; }
        .ag-lock-banner {
            display: flex; justify-content: space-between; align-items: center; gap: 0.85rem; flex-wrap: wrap;
            padding: 0.85rem 1.05rem; border-radius: 18px; border: 1px dashed ${borderAccent};
            background: ${rgba(accent, 0.14)}; color: ${text}; font-size: 0.9rem;
        }
        .ag-preview-bar {
            display: flex; gap: 0.45rem; align-items: center; flex-wrap: wrap;
            padding: 0.72rem 0.9rem; border-radius: 999px; margin: 0.7rem 0;
            border: 1px solid rgba(255,255,255,0.16);
        }
        .ag-modal-bg {
            display: none; position: fixed; inset: 0; z-index: 99990;
            background: rgba(0, 0, 0, 0.82); backdrop-filter: blur(14px);
            justify-content: center; align-items: center; padding: 1rem;
        }
        .ag-modal-bg.open { display: flex; }
        .ag-modal-card {
            width: min(96vw, 800px); max-height: 90dvh; overflow-y: auto;
            background: ${rgba(mixHex(bg, text, 0.04), 0.96)};
            border: 1px solid ${borderAccent};
            border-radius: 26px; padding: 1.4rem 1.5rem; color: ${text};
            box-shadow: 0 24px 60px rgba(0,0,0,0.75), 0 0 36px ${rgba(accent, 0.25)};
        }
        @media (max-width: 900px) {
            .ag-style-trigger { margin: 0 0.2rem; padding: 0.35rem 0.7rem; font-size: 0.7rem; }
        }
        `;
    }

    function applyTheme(idOrObj) {
        if (isGamePage()) return;
        const theme = (idOrObj && typeof idOrObj === 'object') ? idOrObj : resolveTheme(idOrObj);
        let style = document.getElementById(STYLE_ID);
        if (!style) {
            style = document.createElement('style');
            style.id = STYLE_ID;
            (document.head || document.documentElement).appendChild(style);
        }
        style.textContent = buildCss(theme);
        if (document.documentElement) {
            document.documentElement.setAttribute('data-argan-style', theme.id || 'custom');
            document.documentElement.setAttribute('data-argan-surface', getEffectiveSurface(theme));
        }
    }

    function syncActiveToServer(activeId, surfaceStyle) {
        fetch(`${API_BASE}/active`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'same-origin',
            body: JSON.stringify({ active_theme_id: activeId, surface_style: surfaceStyle })
        }).then((res) => {
            if (res.ok) { serverSyncState = 'synced'; serverLoggedIn = true; refreshAllStudios(); }
            else if (res.status === 401) { serverSyncState = 'login_required'; serverLoggedIn = false; refreshAllStudios(); }
            else if (res.status === 404) { serverSyncState = 'unavailable'; refreshAllStudios(); }
        }).catch(() => {});
    }

    function setPreset(id) {
        const theme = resolveTheme(id);
        try {
            localStorage.setItem(STORAGE_ACTIVE, theme.id);
            if (!isLoggedInUser() && theme.surface) {
                localStorage.removeItem(STORAGE_SURFACE);
            } else if (theme.id === 'argan-legacy') {
                localStorage.setItem(STORAGE_SURFACE, 'neon');
            }
        } catch (_) {}
        applyTheme(theme);
        window.dispatchEvent(new CustomEvent('arganPillThemeChanged', { detail: theme }));
        refreshAllStudios();
        syncActiveToServer(theme.id, getEffectiveSurface(theme));
        return theme;
    }

    function setSurfaceStyle(surfaceId) {
        if (!isLoggedInUser()) return;
        if (!['glass', 'neon', 'claymorphism', 'solid'].includes(surfaceId)) return;
        try { localStorage.setItem(STORAGE_SURFACE, surfaceId); } catch (_) {}
        const theme = resolveTheme(getActiveId());
        applyTheme(theme);
        window.dispatchEvent(new CustomEvent('arganPillThemeChanged', { detail: Object.assign({}, theme, { surface: surfaceId }) }));
        refreshAllStudios();
        syncActiveToServer(theme.id, surfaceId);
    }

    async function saveCustomStyle(data) {
        if (!isUltraUser()) {
            throw new Error('Vlastní styly vyžadují předplatné ULTRA.');
        }
        const name = String(data.name || '').trim().slice(0, 40) || 'Můj ULTRA styl';
        const bg = isValidHex(data.bg) ? data.bg : '#000000';
        const text = isValidHex(data.text) ? data.text : '#E5DED4';
        const accent = isValidHex(data.accent) ? data.accent : '#1B03A3';
        const radius = ['pill', 'soft', 'sharp'].includes(data.radius) ? data.radius : 'pill';
        const surface = ['glass', 'neon', 'claymorphism', 'solid'].includes(data.surface) ? data.surface : getEffectiveSurface(resolveTheme(getActiveId()));

        try {
            const res = await fetch(`${API_BASE}/custom`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                credentials: 'same-origin',
                body: JSON.stringify({ name, bg, text, accent, radius, surface })
            });
            if (res.status === 403) {
                const err = await res.json().catch(() => ({}));
                throw new Error(err.error || 'Tvorba vlastních stylů vyžaduje ULTRA předplatné.');
            }
            if (res.ok) {
                const d = await res.json();
                serverSyncState = 'synced';
                serverLoggedIn = true;
                if (Array.isArray(d.custom_themes)) saveCustomStylesList(d.custom_themes);
                try {
                    localStorage.setItem(STORAGE_ACTIVE, d.active_theme_id);
                    localStorage.setItem(STORAGE_SURFACE, surface);
                } catch (_) {}
                applyTheme(d.active_theme_id);
                refreshAllStudios();
                return d.theme;
            }
            if (res.status === 401) serverSyncState = 'login_required';
            else if (res.status === 404) serverSyncState = 'unavailable';
        } catch (err) {
            if (err && /ULTRA/.test(err.message || '')) throw err;
            serverSyncState = 'unavailable';
        }

        const id = 'ultra-' + Date.now().toString(36);
        const entry = { id, name, desc: `${bg} · ${text} · ${accent}`, bg, text, accent, radius, surface, badge: 'ULTRA · LOCAL' };
        const list = getCustomStyles();
        list.unshift(entry);
        saveCustomStylesList(list.slice(0, 12));
        try {
            localStorage.setItem(STORAGE_ACTIVE, id);
            localStorage.setItem(STORAGE_SURFACE, surface);
        } catch (_) {}
        applyTheme(entry);
        refreshAllStudios();
        return entry;
    }

    async function deleteCustomStyle(id) {
        try {
            const res = await fetch(`${API_BASE}/custom/${encodeURIComponent(id)}`, {
                method: 'DELETE',
                credentials: 'same-origin'
            });
            if (res.ok) {
                const d = await res.json();
                serverSyncState = 'synced';
                if (Array.isArray(d.custom_themes)) saveCustomStylesList(d.custom_themes);
                try { localStorage.setItem(STORAGE_ACTIVE, d.active_theme_id || 'argan-default'); } catch (_) {}
                applyTheme(getActiveId());
                refreshAllStudios();
                return;
            }
        } catch (_) {}
        const list = getCustomStyles().filter(c => c.id !== id);
        saveCustomStylesList(list);
        if (getActiveId() === id) setPreset('argan-default');
        else refreshAllStudios();
    }

    function esc(s) {
        return String(s == null ? '' : s)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    }

    function renderStudioInto(container) {
        if (!container) return;
        const activeId = getActiveId();
        const loggedIn = isLoggedInUser();
        const ultra = isUltraUser();
        const customs = getCustomStyles();
        const cur = resolveTheme(activeId);
        const activeSurface = getEffectiveSurface(cur);

        const presetCards = ADMIN_PRESETS.map(p => `
            <button type="button" class="ag-preset-card ${p.id === activeId ? 'active' : ''}" data-ag-preset="${esc(p.id)}">
                <div class="ag-swatches">
                    <span class="ag-swatch" style="background:${esc(p.bg)};"></span>
                    <span class="ag-swatch" style="background:${esc(p.text)};"></span>
                    <span class="ag-swatch" style="background:${esc(p.accent)};"></span>
                    ${p.accent2 ? `<span class="ag-swatch" style="background:${esc(p.accent2)};"></span>` : ''}
                </div>
                <div class="ag-preset-name">${esc(p.name)}</div>
                <div class="ag-preset-desc">${esc(p.desc)}</div>
                <span class="ag-badge">${esc(p.badge)}</span>
            </button>
        `).join('');

        const surfaceCards = SURFACE_STYLES.map(s => `
            <button type="button" class="ag-preset-card ${s.id === activeSurface ? 'active' : ''}" data-ag-surface="${esc(s.id)}" ${loggedIn ? '' : 'disabled style="opacity:0.5;cursor:not-allowed;"'}>
                <div style="font-size:1.35rem;line-height:1;">${s.icon}</div>
                <div class="ag-preset-name">${esc(s.name)}</div>
                <div class="ag-preset-desc">${esc(s.desc)}</div>
            </button>
        `).join('');

        const customCards = customs.map(c => `
            <div class="ag-preset-card ${c.id === activeId ? 'active' : ''}" style="position:relative;">
                <button type="button" data-ag-preset="${esc(c.id)}" style="all:unset;cursor:pointer;display:flex;flex-direction:column;gap:0.4rem;">
                    <div class="ag-swatches">
                        <span class="ag-swatch" style="background:${esc(c.bg)};"></span>
                        <span class="ag-swatch" style="background:${esc(c.text)};"></span>
                        <span class="ag-swatch" style="background:${esc(c.accent)};"></span>
                    </div>
                    <div class="ag-preset-name">${esc(c.name)}</div>
                    <div class="ag-preset-desc">${esc(c.desc)}</div>
                    <span class="ag-badge">${esc(c.badge || 'ULTRA')}</span>
                </button>
                <button type="button" data-ag-del="${esc(c.id)}" title="Smazat styl"
                    style="position:absolute;top:10px;right:10px;border:none;background:rgba(255,0,80,0.22);color:#ff9ec2;border-radius:999px;width:24px;height:24px;cursor:pointer;font-weight:800;">×</button>
            </div>
        `).join('');

        container.innerHTML = `
            <div style="display:flex;justify-content:space-between;align-items:center;gap:0.6rem;flex-wrap:wrap;">
                <div>
                    <div style="font-family:'Orbitron',sans-serif;font-size:1rem;font-weight:800;">🎨 Admin Made palety (FREE pro všechny)</div>
                    <div style="font-size:0.86rem;color:var(--ag-muted);">Výchozí: <code>#000000</code> · <code>#E5DED4</code> · <code>#1B03A3</code> · OG: <b>Argan Legacy</b> · <span style="font-weight:700;">${esc(syncBadgeText())}</span></div>
                </div>
                <button type="button" class="ag-pill-btn" data-ag-preset="argan-default" style="padding:0.42rem 0.9rem;border:1px solid var(--ag-border);background:transparent;color:var(--ag-text);cursor:pointer;font-family:'Orbitron',sans-serif;font-size:0.7rem;">↺ Reset Default</button>
            </div>
            <div class="ag-studio-grid">${presetCards}</div>

            <div class="ag-section-box">
                <div class="ag-ultra-head">
                    <div style="font-family:'Orbitron',sans-serif;font-size:0.95rem;font-weight:800;">🧱 Styl povrchu (Glass / Neon / Claymorphism / Solid)</div>
                    <span class="ag-ultra-pill">${loggedIn ? '👤 ÚČET AKTIVNÍ' : '🔒 PRO PŘIHLÁŠENÉ'}</span>
                </div>
                ${loggedIn ? `
                    <div class="ag-surface-grid">${surfaceCards}</div>
                ` : `
                    <div class="ag-surface-grid">${surfaceCards}</div>
                    <div class="ag-lock-banner" style="margin-top:0.75rem;">
                        <div>Přepínání stylu povrchu (<b>Liquid Glass</b>, <b>Neon</b>, <b>Claymorphism</b>, <b>Solid Color</b>) je zdarma pro všechny s účtem.</div>
                        <a href="account.html" class="ag-pill-btn primary" style="text-decoration:none;padding:0.5rem 1.05rem;font-family:'Orbitron',sans-serif;font-size:0.74rem;font-weight:800;white-space:nowrap;">🔑 Přihlásit se →</a>
                    </div>
                `}
            </div>

            <div class="ag-section-box">
                <div class="ag-ultra-head">
                    <div style="font-family:'Orbitron',sans-serif;font-size:0.95rem;font-weight:800;">✨ Vlastní barvy &amp; styly (Custom Theme Studio)</div>
                    <span class="ag-ultra-pill">${ultra ? '👑 ULTRA AKTIVNÍ' : '🔒 POUZE PRO ULTRA'}</span>
                </div>
                ${ultra ? `
                    <div class="ag-color-row">
                        <div class="ag-color-field">
                            <label>Název stylu</label>
                            <input type="text" data-ag-in="name" maxlength="40" placeholder="Můj styl" value="Můj ULTRA styl">
                        </div>
                        <div class="ag-color-field">
                            <label>Pozadí (BG)</label>
                            <input type="color" data-ag-in="bg" value="${esc(cur.bg)}">
                        </div>
                        <div class="ag-color-field">
                            <label>Text / Cream</label>
                            <input type="color" data-ag-in="text" value="${esc(cur.text)}">
                        </div>
                        <div class="ag-color-field">
                            <label>Accent</label>
                            <input type="color" data-ag-in="accent" value="${esc(cur.accent)}">
                        </div>
                        <div class="ag-color-field">
                            <label>Povrch</label>
                            <select data-ag-in="surface">
                                <option value="glass" ${activeSurface === 'glass' ? 'selected' : ''}>Liquid Glass</option>
                                <option value="neon" ${activeSurface === 'neon' ? 'selected' : ''}>Neon</option>
                                <option value="claymorphism" ${activeSurface === 'claymorphism' ? 'selected' : ''}>Claymorphism</option>
                                <option value="solid" ${activeSurface === 'solid' ? 'selected' : ''}>Solid Color</option>
                            </select>
                        </div>
                        <div class="ag-color-field">
                            <label>Zaoblení</label>
                            <select data-ag-in="radius">
                                <option value="pill" ${cur.radius === 'pill' ? 'selected' : ''}>Apple Pill</option>
                                <option value="soft" ${cur.radius === 'soft' ? 'selected' : ''}>Soft Rounded</option>
                                <option value="sharp" ${cur.radius === 'sharp' ? 'selected' : ''}>Sharp Cyber</option>
                            </select>
                        </div>
                    </div>
                    <div class="ag-preview-bar" data-ag-preview style="background:${esc(cur.bg)};color:${esc(cur.text)};">
                        <span style="padding:0.35rem 0.9rem;border-radius:999px;background:${esc(cur.accent)};color:${esc(cur.text)};font-family:'Orbitron',sans-serif;font-size:0.74rem;font-weight:800;">Aktivní pill</span>
                        <span style="padding:0.35rem 0.9rem;border-radius:999px;border:1px solid rgba(255,255,255,0.22);font-family:'Orbitron',sans-serif;font-size:0.74rem;">Náhled textu</span>
                    </div>
                    <div style="display:flex;gap:0.55rem;flex-wrap:wrap;align-items:center;">
                        <button type="button" class="ag-pill-btn primary" data-ag-save="1" style="padding:0.55rem 1.2rem;font-family:'Orbitron',sans-serif;font-size:0.76rem;font-weight:800;cursor:pointer;">💾 Uložit &amp; Aktivovat styl</button>
                        <span data-ag-msg style="font-size:0.84rem;color:var(--ag-muted);"></span>
                    </div>
                    ${customCards ? `<div style="margin-top:0.9rem;font-family:'Orbitron',monospace;font-size:0.7rem;color:var(--ag-muted);">ULOŽENÉ VLASTNÍ STYLY:</div><div class="ag-studio-grid">${customCards}</div>` : ''}
                ` : `
                    <div class="ag-lock-banner">
                        <div>Tvorba a ukládání vlastních barevných stylů je dostupná v předplatném <b>ULTRA</b>. Všech 7 <b>Admin Made</b> palet (včetně <b>Argan Legacy</b>) máš zdarma.</div>
                        <a href="account.html#subscriptions" class="ag-pill-btn primary" style="text-decoration:none;padding:0.52rem 1.1rem;font-family:'Orbitron',sans-serif;font-size:0.74rem;font-weight:800;white-space:nowrap;">👑 Odemknout ULTRA →</a>
                    </div>
                `}
            </div>
        `;

        container.querySelectorAll('[data-ag-preset]').forEach(btn => {
            btn.addEventListener('click', () => setPreset(btn.dataset.agPreset));
        });
        container.querySelectorAll('[data-ag-surface]').forEach(btn => {
            btn.addEventListener('click', () => {
                if (!btn.disabled) setSurfaceStyle(btn.dataset.agSurface);
            });
        });
        container.querySelectorAll('[data-ag-del]').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                deleteCustomStyle(btn.dataset.agDel);
            });
        });

        if (ultra) {
            const getVals = () => ({
                name: container.querySelector('[data-ag-in="name"]')?.value || 'Můj ULTRA styl',
                bg: container.querySelector('[data-ag-in="bg"]')?.value || '#000000',
                text: container.querySelector('[data-ag-in="text"]')?.value || '#E5DED4',
                accent: container.querySelector('[data-ag-in="accent"]')?.value || '#1B03A3',
                surface: container.querySelector('[data-ag-in="surface"]')?.value || 'glass',
                radius: container.querySelector('[data-ag-in="radius"]')?.value || 'pill'
            });
            const updatePreview = () => {
                const v = getVals();
                const pv = container.querySelector('[data-ag-preview]');
                if (!pv) return;
                pv.style.background = v.bg;
                pv.style.color = v.text;
                const spans = pv.querySelectorAll('span');
                const r = v.radius === 'sharp' ? '8px' : (v.radius === 'soft' ? '14px' : '999px');
                if (spans[0]) { spans[0].style.background = v.accent; spans[0].style.color = v.text; spans[0].style.borderRadius = r; }
                if (spans[1]) spans[1].style.borderRadius = r;
            };
            container.querySelectorAll('[data-ag-in="bg"], [data-ag-in="text"], [data-ag-in="accent"], [data-ag-in="radius"], [data-ag-in="surface"]').forEach(el => {
                el.addEventListener('input', updatePreview);
                el.addEventListener('change', updatePreview);
            });
            container.querySelector('[data-ag-save]')?.addEventListener('click', async () => {
                const msg = container.querySelector('[data-ag-msg]');
                if (msg) msg.textContent = '⏳ Ukládám…';
                try {
                    const entry = await saveCustomStyle(getVals());
                    if (msg) msg.textContent = `✅ Uloženo a aktivováno: ${entry.name}`;
                } catch (err) {
                    if (msg) msg.textContent = '❌ ' + (err.message || err);
                }
            });
        }
    }

    function refreshAllStudios() {
        document.querySelectorAll('[data-argan-theme-studio="1"]').forEach(el => renderStudioInto(el));
    }

    function openModal() {
        let modal = document.getElementById(MODAL_ID);
        if (!modal) {
            modal = document.createElement('div');
            modal.id = MODAL_ID;
            modal.className = 'ag-modal-bg';
            modal.innerHTML = `
                <div class="ag-modal-card">
                    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:1rem;padding-bottom:0.75rem;border-bottom:1px solid var(--ag-border);">
                        <h2 style="font-family:'Orbitron',sans-serif;font-size:1.2rem;margin:0;">🎨 Vzhled &amp; Styly argan.fun</h2>
                        <button type="button" id="ag-modal-close" style="border:1px solid var(--ag-border);background:rgba(255,255,255,0.08);color:var(--ag-text);border-radius:999px;width:34px;height:34px;font-size:1.15rem;cursor:pointer;">×</button>
                    </div>
                    <div data-argan-theme-studio="1"></div>
                </div>
            `;
            document.body.appendChild(modal);
            modal.addEventListener('click', (e) => { if (e.target === modal) modal.classList.remove('open'); });
            modal.querySelector('#ag-modal-close')?.addEventListener('click', () => modal.classList.remove('open'));
        }
        renderStudioInto(modal.querySelector('[data-argan-theme-studio="1"]'));
        modal.classList.add('open');
    }

    function injectSidebarButton() {
        if (isGamePage()) return;
        const sidebar = document.querySelector('.sidebar');
        if (!sidebar || sidebar.querySelector('.ag-style-trigger')) return;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'ag-style-trigger';
        btn.innerHTML = '🎨 Styl &amp; Barvy';
        btn.addEventListener('click', openModal);
        const userBox = sidebar.querySelector('#sidebar-user-box');
        if (userBox && userBox.parentNode === sidebar) sidebar.insertBefore(btn, userBox);
        else sidebar.appendChild(btn);
    }

    window.ArganPillTheme = {
        ADMIN_PRESETS,
        SURFACE_STYLES,
        isLoggedInUser,
        isUltraUser,
        getActiveId,
        getEffectiveSurface: () => getEffectiveSurface(resolveTheme(getActiveId())),
        getActiveTheme: () => resolveTheme(getActiveId()),
        getCustomStyles,
        setPreset,
        setSurfaceStyle,
        saveCustomStyle,
        deleteCustomStyle,
        renderStudioInto,
        openModal
    };

    applyTheme(getActiveId());

    const boot = () => {
        applyTheme(getActiveId());
        injectSidebarButton();
        refreshAllStudios();
        loadFromServer();
    };
    window.addEventListener('arganSessionRestored', () => {
        loadFromServer();
        refreshAllStudios();
    });
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
    else boot();
})();
