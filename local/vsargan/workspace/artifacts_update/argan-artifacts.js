(function () {
    'use strict';

    const MAX_BYTES = 4 * 1024 * 1024;
    const IDB_NAME = 'argan_artifacts_local_v1';
    const IDB_STORE = 'community_artifacts';

    const BUILTIN_FALLBACK = [
        {
            slug: 'sz-d1-neon',
            title: 'SŽ D1 Neon – Návěstidla, značky a simulátor',
            description: 'Interaktivní výuková aplikace českých železničních návěstí SŽ D1 v neon-cyberpunkovém stylu: hlavní i seřaďovací návěstidlo s detekcí neplatných kombinací, katalog SVG značek (včetně rozdílu modrého kosočtverce vs. Stůj a animované výkolejky) a 2.5D HTML5 Canvas simulátor jízdy se zvuky Web Audio API a inspekčním crash-testem.',
            author: 'arga(n)',
            source: 'argan',
            tags: ['železnice', 'SŽ D1', 'simulátor', 'návěstidla', 'výkolejka', 'ETCS', 'Web Audio', 'Canvas'],
            featured: true,
            status: 'approved',
            entry_url: 'artefakty/sz-d1-neon/index.html',
            thumb_url: 'artefakty/sz-d1-neon/thumb.svg',
            created_at: '2026-12-25T14:00:00Z',
            updated_at: '2026-12-25T14:00:00Z',
            security_status: 'verified'
        }
    ];

    const BLOCK_RULES = [
        { id: 'parent_access', msg: 'Přístup k nadřazenému oknu/DOM (parent/top/frameElement)', re: /\b(?:window\s*\.\s*)?(?:parent|top)\s*\.\s*(?:document|localStorage|sessionStorage|location|fetch|eval|postMessage\s*\(\s*['"]admin)|\bframeElement\b/i },
        { id: 'storage_cookie_theft', msg: 'Pokus o čtení tokenů, cookies nebo session portálu', re: /\b(?:argan_session|argan_device|argan_admin|argan_mcp_token)\b|document\s*\.\s*cookie/i },
        { id: 'admin_api_call', msg: 'Pokus o volání interních admin/MCP API portálu', re: /\/api\/(?:admin|mcp|mail|auth\/login|auth\/me)\b/i },
        { id: 'obfuscated_exec', msg: 'Podezřelé obfuskované spouštění kódu (eval/Function + atob)', re: /(?:\beval\s*\(\s*atob\b|\bnew\s+Function\s*\(|\batob\s*\([^)]{120,})/i },
        { id: 'active_embed', msg: 'Zakázané legacy objekty (<object>, <embed>, <applet>)', re: /<\s*(?:object|embed|applet)\b/i },
        { id: 'base_hijack', msg: 'Nebezpečný tag <base href=...>', re: /<\s*base\b[^>]*href\s*=/i }
    ];

    const WARN_RULES = [
        { id: 'network_call', msg: 'Síťové volání (fetch/XHR/WebSocket/sendBeacon) – v izolovaném sandboxu je blokováno', re: /\b(?:fetch|XMLHttpRequest|WebSocket|EventSource|sendBeacon)\s*\(/i },
        { id: 'meta_refresh', msg: 'Automatické přesměrování přes <meta http-equiv="refresh">', re: /http-equiv\s*=\s*['"]?refresh/i },
        { id: 'external_script', msg: 'Externí <script src="https://..."> – může být omezeno CSP sandboxem', re: /<\s*script\b[^>]*\bsrc\s*=\s*['"]?https?:\/\//i },
        { id: 'doc_write', msg: 'Použití document.write()', re: /\bdocument\s*\.\s*write(?:ln)?\s*\(/i }
    ];

    let apiMode = 'checking';
    let allItems = [...BUILTIN_FALLBACK];
    let activeTab = 'argan';
    let activeTag = 'ALL';
    let selectedFile = null;
    let selectedHtmlText = '';
    let selectedScan = null;
    // Multi-file / folder auto-map bundle state
    // entries: [{ relPath, ext, size, text, file }]
    let bundleEntries = [];
    let bundleIgnored = [];
    let bundleFolderName = '';
    let bundleEntryPath = '';
    let bundleAutoInjectUnref = true;
    let openArtifactBlobUrl = null;
    let activeViewerItem = null;
    let editingItem = null;
    let ownedSlugs = new Set();
    let isAdminUser = false;

    function isOwner(item) {
        if (!item) return false;
        if (item._local_only) return true;
        if (item.can_edit) return true;
        if (isAdminUser) return true;
        return ownedSlugs.has(item.slug);
    }

    function refreshPublishAdminUi() {
        if (editingItem) return;
        const submitBtn = document.getElementById('upload-submit-btn');
        if (!submitBtn) return;
        if (isAdminUser) {
            submitBtn.textContent = '⚡ Publikovat do Argan Made (ADMIN)';
        } else {
            submitBtn.textContent = '🚀 Publikovat do User Made';
        }
    }

    async function loadOwnershipInfo() {
        try {
            const u = JSON.parse(localStorage.getItem('argan_user') || 'null');
            if (u && (u.is_admin || String(u.role || '').toLowerCase() === 'admin')) {
                isAdminUser = true;
                refreshPublishAdminUi();
            }
        } catch (_) {}
        if (apiMode !== 'live') return;
        try {
            const res = await fetch('/api/artifacts/mine', { credentials: 'same-origin', cache: 'no-store' });
            if (!res.ok) return;
            const d = await res.json();
            if (d && d.ok) {
                ownedSlugs = new Set(Array.isArray(d.slugs) ? d.slugs : []);
                isAdminUser = Boolean(d.is_admin);
                refreshPublishAdminUi();
                renderCards();
            }
        } catch (_) {}
    }

    async function downloadArtifact(item) {
        if (!item) return;
        const filename = `${String(item.slug || 'artifact').replace(/[^a-z0-9_-]/gi, '-')}.html`;
        const triggerBlob = (content) => {
            const blob = new Blob([content], { type: 'text/html;charset=utf-8' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = filename;
            document.body.appendChild(a);
            a.click();
            a.remove();
            setTimeout(() => { try { URL.revokeObjectURL(url); } catch (_) {} }, 1500);
        };

        if (item._local_only && item._html_content) {
            triggerBlob(item._html_content);
            return;
        }
        const rawUrl = item.source === 'argan'
            ? (item.entry_url || '')
            : (item.entry_url || `/api/artifacts/${encodeURIComponent(item.slug)}/raw`);
        if (!rawUrl) return;
        try {
            const res = await fetch(rawUrl, { credentials: 'same-origin' });
            if (!res.ok) throw new Error('HTTP ' + res.status);
            const html = await res.text();
            triggerBlob(html);
        } catch (_) {
            window.open(rawUrl + (rawUrl.includes('?') ? '&' : '?') + 'download=1', '_blank', 'noopener,noreferrer');
        }
    }

    function startEditArtifact(item) {
        if (!isOwner(item)) return;
        editingItem = item;
        resetUploadForm(true);
        const banner = document.getElementById('edit-banner');
        const bname = document.getElementById('edit-banner-name');
        const heading = document.getElementById('publish-heading');
        const submitBtn = document.getElementById('upload-submit-btn');
        if (banner) banner.hidden = false;
        if (bname) bname.textContent = `${item.title} (${item.slug})`;
        if (heading) heading.textContent = `✏️ Přepsat / upravit artefakt`;
        if (submitBtn) submitBtn.textContent = '💾 Uložit změny';

        const tEl = document.getElementById('up-title');
        const dEl = document.getElementById('up-desc');
        const aEl = document.getElementById('up-author');
        const gEl = document.getElementById('up-tags');
        if (tEl) tEl.value = item.title || '';
        if (dEl) dEl.value = item.description || '';
        if (aEl) aEl.value = item.author || 'Anonym';
        if (gEl) gEl.value = (item.tags || []).join(', ');
        closeViewer();
        setTab('publish', true);
    }

    function cancelEditArtifact() {
        editingItem = null;
        resetUploadForm(false);
        const banner = document.getElementById('edit-banner');
        const heading = document.getElementById('publish-heading');
        const submitBtn = document.getElementById('upload-submit-btn');
        if (banner) banner.hidden = true;
        if (heading) heading.textContent = '🚀 Nahrát / Publish HTML artefakt';
        refreshPublishAdminUi();
    }

    function escapeHtml(s) {
        return String(s == null ? '' : s)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function tr(s) {
        return (window.ArganI18n && typeof window.ArganI18n.t === 'function') ? window.ArganI18n.t(s) : s;
    }

    function formatBytes(n) {
        if (!n) return '';
        if (n < 1024) return `${n} B`;
        if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
        return `${(n / (1024 * 1024)).toFixed(2)} MB`;
    }

    function formatDate(iso) {
        if (!iso) return '';
        try {
            const d = new Date(iso);
            if (Number.isNaN(d.getTime())) return '';
            return d.toLocaleDateString('cs-CZ');
        } catch (_) {
            return '';
        }
    }

    function updateSidebarUser() {
        const TIER_NAMES = {
            free: 'FREE', edu: 'EDU TARIF', cyber_pass: 'CYBER PASS',
            argan_vip: 'ARGAN VIP', ultra: 'ULTRA TARIF'
        };
        let savedUser = null;
        try { savedUser = JSON.parse(localStorage.getItem('argan_user') || 'null'); } catch (_) {}
        const lbl = document.getElementById('sb-status-label');
        const uname = document.getElementById('sb-username');
        const tier = document.getElementById('sb-tier');
        if (savedUser && savedUser.username) {
            if (lbl) lbl.textContent = tr('Přihlášen jako');
            if (uname) uname.textContent = savedUser.username;
            const t = savedUser.subscription || 'free';
            if (tier) tier.textContent = TIER_NAMES[t] || t.toUpperCase();
        } else {
            if (lbl) lbl.textContent = tr('Nepřihlášen');
            if (uname) uname.textContent = tr('Přihlásit se ➔');
            if (tier) tier.textContent = 'FREE';
        }
    }

    function openLocalDb() {
        return new Promise((resolve, reject) => {
            if (!window.indexedDB) return reject(new Error('IndexedDB unavailable'));
            const req = indexedDB.open(IDB_NAME, 1);
            req.onupgradeneeded = (e) => {
                const db = e.target.result;
                if (!db.objectStoreNames.contains(IDB_STORE)) {
                    db.createObjectStore(IDB_STORE, { keyPath: 'slug' });
                }
            };
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => reject(req.error);
        });
    }

    async function idbGetAll() {
        try {
            const db = await openLocalDb();
            return await new Promise((resolve, reject) => {
                const tx = db.transaction(IDB_STORE, 'readonly');
                const r = tx.objectStore(IDB_STORE).getAll();
                r.onsuccess = () => resolve(Array.isArray(r.result) ? r.result : []);
                r.onerror = () => reject(r.error);
            });
        } catch (_) {
            return [];
        }
    }

    async function idbPut(item) {
        const db = await openLocalDb();
        return new Promise((resolve, reject) => {
            const tx = db.transaction(IDB_STORE, 'readwrite');
            const r = tx.objectStore(IDB_STORE).put(item);
            r.onsuccess = () => resolve(true);
            r.onerror = () => reject(r.error);
        });
    }

    async function loadOfficialManifest() {
        try {
            const res = await fetch('artefakty/index.json?v=20261225art1', { cache: 'no-store' });
            if (res.ok) {
                const data = await res.json();
                if (Array.isArray(data) && data.length) return data;
            }
        } catch (_) {}
        return BUILTIN_FALLBACK;
    }

    function ensureSzFirst(list, hasQuery) {
        const copy = [...list];
        if (!hasQuery) {
            const idx = copy.findIndex(x => x.slug === 'sz-d1-neon');
            if (idx > 0) {
                const [sz] = copy.splice(idx, 1);
                copy.unshift(sz);
            }
        }
        return copy;
    }

    async function fetchCatalog() {
        const pill = document.getElementById('api-status-pill');
        const notice = document.getElementById('fallback-notice');

        try {
            const res = await fetch('/api/artifacts', { cache: 'no-store' });
            if (res.ok) {
                const data = await res.json();
                if (data && data.ok && Array.isArray(data.items)) {
                    apiMode = 'live';
                    allItems = data.items;
                    if (!allItems.some(x => x.slug === 'sz-d1-neon')) {
                        const manifest = await loadOfficialManifest();
                        allItems = [...manifest, ...allItems];
                    }
                    if (pill) {
                        pill.textContent = '● API LIVE';
                        pill.classList.remove('fallback');
                    }
                    if (notice) notice.style.display = 'none';
                    allItems = ensureSzFirst(allItems, false);
                    refreshUI();
                    applyRouteFromUrl();
                    loadOwnershipInfo();
                    return;
                }
            }
        } catch (_) {}

        apiMode = 'fallback';
        const manifest = await loadOfficialManifest();
        const localItems = await idbGetAll();
        allItems = ensureSzFirst([...manifest, ...localItems], false);
        if (pill) {
            pill.textContent = '● LOKÁLNÍ REŽIM';
            pill.classList.add('fallback');
        }
        if (notice) {
            notice.style.display = 'block';
        }
        refreshUI();
        applyRouteFromUrl();
    }

    function readUrlState() {
        const sp = new URLSearchParams(window.location.search);
        const tabParam = (sp.get('tab') || '').toLowerCase();
        const openParam = sp.get('open') || '';
        const hash = (window.location.hash || '').replace(/^#/, '').trim();
        const hl = hash.toLowerCase();

        const mapTab = (v) => {
            if (v === 'argan' || v === 'all') return 'argan';
            if (v === 'user' || v === 'community') return 'user';
            if (v === 'publish' || v === 'upload') return 'publish';
            return '';
        };

        let tab = mapTab(tabParam) || mapTab(hl) || 'argan';
        let openSlug = openParam;
        if (hash && !mapTab(hl) && !openSlug) openSlug = hash;
        return { tab, openSlug };
    }

    function pushUrlState(tab, openSlug) {
        try {
            const url = new URL(window.location.href);
            if (tab && tab !== 'argan') url.searchParams.set('tab', tab);
            else url.searchParams.delete('tab');
            if (openSlug) url.searchParams.set('open', openSlug);
            else url.searchParams.delete('open');
            url.hash = '';
            window.history.replaceState({}, '', url.pathname + url.search);
        } catch (_) {}
    }

    function moveTabIndicator() {
        const track = document.getElementById('apple-tabs');
        const indicator = document.getElementById('apple-tab-indicator');
        if (!track || !indicator) return;
        const activeBtn = track.querySelector(`.apple-tab[data-tab="${activeTab}"]`);
        if (!activeBtn) return;
        indicator.style.width = `${activeBtn.offsetWidth}px`;
        indicator.style.transform = `translateX(${activeBtn.offsetLeft - 5}px)`;
    }

    function applyRouteFromUrl() {
        const { tab, openSlug } = readUrlState();
        setTab(tab, false);
        if (openSlug) {
            const found = allItems.find(x => x.slug === openSlug);
            if (found) openViewer(found, false);
        }
    }

    function setTab(tab, updateUrl = true) {
        if (tab === 'all') tab = 'argan';
        if (tab === 'community') tab = 'user';
        if (tab === 'upload') tab = 'publish';
        activeTab = ['argan', 'user', 'publish'].includes(tab) ? tab : 'argan';

        const track = document.getElementById('apple-tabs');
        if (track) track.dataset.active = activeTab;

        document.querySelectorAll('.apple-tab').forEach(btn => {
            const on = btn.dataset.tab === activeTab;
            btn.classList.toggle('active', on);
            btn.setAttribute('aria-selected', on ? 'true' : 'false');
        });

        const browsePanel = document.getElementById('browse-panel');
        const publishPanel = document.getElementById('publish-panel');
        const isPublish = activeTab === 'publish';
        if (browsePanel) {
            browsePanel.hidden = isPublish;
            browsePanel.setAttribute('aria-labelledby', activeTab === 'user' ? 'tab-user' : 'tab-argan');
        }
        if (publishPanel) publishPanel.hidden = !isPublish;

        moveTabIndicator();
        requestAnimationFrame(moveTabIndicator);

        if (updateUrl) pushUrlState(activeTab, activeViewerItem ? activeViewerItem.slug : '');
        if (!isPublish) renderCards();
    }

    function buildTagPills() {
        const box = document.getElementById('tag-pills');
        if (!box) return;
        const counts = {};
        allItems.forEach(item => {
            (item.tags || []).forEach(t => {
                const k = String(t).trim();
                if (k) counts[k] = (counts[k] || 0) + 1;
            });
        });
        const topTags = Object.keys(counts).sort((a, b) => counts[b] - counts[a] || a.localeCompare(b, 'cs')).slice(0, 8);
        let html = `<button type="button" class="cat-pill ${activeTag === 'ALL' ? 'active' : ''}" data-tag="ALL">${tr('🌐 Všechny tagy')}</button>`;
        topTags.forEach(tag => {
            html += `<button type="button" class="cat-pill ${activeTag === tag ? 'active' : ''}" data-tag="${escapeHtml(tag)}">#${escapeHtml(tag)} (${counts[tag]})</button>`;
        });
        box.innerHTML = html;
        box.querySelectorAll('.cat-pill').forEach(btn => {
            btn.addEventListener('click', () => {
                activeTag = btn.dataset.tag || 'ALL';
                box.querySelectorAll('.cat-pill').forEach(b => b.classList.toggle('active', b === btn));
                renderCards();
            });
        });
    }

    function updateCounts() {
        const cArg = allItems.filter(x => x.source === 'argan').length;
        const cUsr = allItems.filter(x => x.source === 'community').length;
        const elArg = document.getElementById('cnt-argan');
        const elUsr = document.getElementById('cnt-user');
        if (elArg) elArg.textContent = cArg;
        if (elUsr) elUsr.textContent = cUsr;
        requestAnimationFrame(moveTabIndicator);
    }

    function renderCards() {
        const grid = document.getElementById('artifacts-grid');
        const empty = document.getElementById('empty-state');
        if (!grid) return;

        const q = (document.getElementById('art-search')?.value || '').trim().toLowerCase();
        const sortBy = document.getElementById('art-sort')?.value || 'newest';
        const srcFilter = activeTab === 'user' ? 'community' : 'argan';

        let list = allItems.filter(item => {
            if (item.source !== srcFilter) return false;
            if (activeTag !== 'ALL' && !(item.tags || []).includes(activeTag)) return false;
            if (q) {
                const hay = `${item.title} ${item.description} ${item.author} ${(item.tags || []).join(' ')} ${item.source}`.toLowerCase();
                if (!hay.includes(q)) return false;
            }
            return true;
        });

        if (sortBy === 'title_asc') {
            list.sort((a, b) => String(a.title || '').localeCompare(String(b.title || ''), 'cs'));
        } else if (sortBy === 'title_desc') {
            list.sort((a, b) => String(b.title || '').localeCompare(String(a.title || ''), 'cs'));
        } else {
            list.sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));
        }
        list = ensureSzFirst(list, Boolean(q) || sortBy === 'title_desc');

        grid.innerHTML = '';
        if (!list.length) {
            if (empty) {
                empty.style.display = 'block';
                if (activeTab === 'user') {
                    empty.innerHTML = 'Zatím tu není žádný <b>User Made</b> artefakt. Přepni na tab <b>Nahrát / Publish</b> a nahraj první <b>.html</b> soubor! <div style="margin-top:0.9rem;"><button type="button" class="btn-submit" id="empty-go-publish">＋ Přejít na Nahrát / Publish</button></div>';
                    empty.querySelector('#empty-go-publish')?.addEventListener('click', () => setTab('publish', true));
                } else {
                    empty.innerHTML = 'Žádný artefakt neodpovídá zvolenému filtru nebo hledání.';
                }
            }
            return;
        }
        if (empty) empty.style.display = 'none';

        list.forEach(item => {
            const isArgan = item.source === 'argan';
            const isFeat = Boolean(item.featured || item.slug === 'sz-d1-neon');
            const isLocal = Boolean(item._local_only);

            const card = document.createElement('article');
            card.className = 'artifact-card' + (isFeat ? ' featured' : '') + (!isArgan ? ' community' : '');
            card.dataset.slug = item.slug;

            const srcLabel = isArgan ? (isFeat ? '⭐ OD ARGAN · #1' : '⚡ OD ARGAN') : '🧬 OD KOMUNITY';
            const secBadge = isLocal
                ? '<span class="sec-badge local">LOCAL ONLY</span>'
                : (item.security_status === 'warn'
                    ? '<span class="sec-badge warn">⚠ VAROVÁNÍ</span>'
                    : (isArgan ? '<span class="sec-badge">VERIFIED</span>' : '<span class="sec-badge">SANDBOX</span>'));

            const thumbHtml = item.thumb_url
                ? `<img src="${escapeHtml(item.thumb_url)}" alt="${escapeHtml(item.title)}" loading="lazy">`
                : `<div class="community-thumb-art"><span class="big-ico">🧪</span><span>HTML5 ARTIFACT</span></div>`;

            const tagsHtml = (item.tags || []).slice(0, 5).map(t => `<span class="artifact-tag">#${escapeHtml(t)}</span>`).join('');
            const sizeTxt = item.file_size ? ` · ${formatBytes(item.file_size)}` : '';
            const dateTxt = formatDate(item.created_at);

            card.innerHTML = `
                <div class="artifact-thumb-wrap">
                    ${thumbHtml}
                    <span class="src-badge ${isArgan ? '' : 'community'}">${srcLabel}</span>
                    ${secBadge}
                </div>
                <div class="artifact-body">
                    <h3 class="artifact-title">${escapeHtml(item.title)}</h3>
                    <p class="artifact-desc">${escapeHtml(item.description)}</p>
                    ${tagsHtml ? `<div class="artifact-tags">${tagsHtml}</div>` : ''}
                    <div class="artifact-meta">
                        <span>👤 ${escapeHtml(item.author || 'Anonym')}</span>
                        <span>${escapeHtml(dateTxt)}${escapeHtml(sizeTxt)}</span>
                    </div>
                    <div class="artifact-actions">
                        <button type="button" class="btn-launch" data-action="open">▶ Otevřít</button>
                        <button type="button" class="btn-ext" data-action="dl" title="Stáhnout HTML">⬇</button>
                        ${isOwner(item) ? '<button type="button" class="btn-ext edit-owner" data-action="edit" title="Upravit / Přepsat artefakt">✏️</button>' : ''}
                        <button type="button" class="btn-ext" data-action="ext" title="Otevřít samostatně">↗</button>
                    </div>
                </div>
            `;
            card.querySelector('[data-action="open"]').addEventListener('click', () => openViewer(item, true));
            card.querySelector('[data-action="dl"]').addEventListener('click', () => downloadArtifact(item));
            card.querySelector('[data-action="edit"]')?.addEventListener('click', () => startEditArtifact(item));
            card.querySelector('[data-action="ext"]').addEventListener('click', () => openStandalone(item));
            grid.appendChild(card);
        });
    }

    function refreshUI() {
        updateCounts();
        buildTagPills();
        renderCards();
    }

    function cleanupBlobUrl() {
        if (openArtifactBlobUrl) {
            try { URL.revokeObjectURL(openArtifactBlobUrl); } catch (_) {}
            openArtifactBlobUrl = null;
        }
    }

    function openStandalone(item) {
        if (item.source === 'argan' && item.entry_url) {
            window.open(item.entry_url, '_blank', 'noopener,noreferrer');
            return;
        }
        if (item._local_only && item._html_content) {
            openViewer(item, true);
            return;
        }
        if (item.entry_url) {
            window.open(item.entry_url, '_blank', 'noopener,noreferrer');
        }
    }

    function openViewer(item, updateUrl = true) {
        activeViewerItem = item;
        cleanupBlobUrl();

        const modal = document.getElementById('viewer-modal');
        const box = document.getElementById('viewer-box');
        const title = document.getElementById('viewer-title');
        const extLink = document.getElementById('viewer-open-ext');
        const sandboxPill = document.getElementById('viewer-sandbox-pill');
        const oldFrame = document.getElementById('artifact-frame');

        if (!modal || !oldFrame) return;

        const frame = document.createElement('iframe');
        frame.id = 'artifact-frame';
        frame.setAttribute('referrerpolicy', 'no-referrer');
        frame.setAttribute('allowfullscreen', '');
        frame.setAttribute('sandbox', 'allow-scripts');

        if (item._local_only && item._html_content) {
            frame.srcdoc = item._html_content;
            if (sandboxPill) sandboxPill.textContent = '🔒 SANDBOX: allow-scripts (bez allow-same-origin) · LOCAL';
            if (extLink) extLink.style.display = 'none';
        } else if (item.source === 'argan' && item.entry_url) {
            frame.src = item.entry_url + (item.entry_url.includes('?') ? '&' : '?') + 'v=20261225art1';
            if (sandboxPill) sandboxPill.textContent = '🔒 SANDBOX: allow-scripts (bez allow-same-origin) · ARGAN';
            if (extLink) {
                extLink.style.display = 'inline-flex';
                extLink.href = item.entry_url;
            }
        } else {
            const rawUrl = item.entry_url || `/api/artifacts/${encodeURIComponent(item.slug)}/raw`;
            frame.src = rawUrl;
            if (sandboxPill) sandboxPill.textContent = '🔒 SANDBOX: allow-scripts (bez allow-same-origin)';
            if (extLink) {
                extLink.style.display = 'inline-flex';
                extLink.href = rawUrl;
            }
        }

        oldFrame.replaceWith(frame);
        if (title) title.textContent = item.title;
        const editBtn = document.getElementById('viewer-edit-btn');
        if (editBtn) editBtn.style.display = isOwner(item) ? 'inline-flex' : 'none';
        if (box) box.classList.remove('fullscreen');
        modal.classList.add('open');
        if (updateUrl) pushUrlState(activeTab, item.slug);
    }

    function closeViewer() {
        const modal = document.getElementById('viewer-modal');
        const frame = document.getElementById('artifact-frame');
        if (document.fullscreenElement && document.exitFullscreen) {
            document.exitFullscreen().catch(() => {});
        }
        if (modal) modal.classList.remove('open');
        if (frame) {
            frame.removeAttribute('src');
            frame.removeAttribute('srcdoc');
        }
        cleanupBlobUrl();
        activeViewerItem = null;
        pushUrlState(activeTab, '');
    }

    function toggleViewerFullscreen() {
        const box = document.getElementById('viewer-box');
        const btn = document.getElementById('viewer-fs-btn');
        if (!box) return;
        const goingFs = !box.classList.contains('fullscreen');
        box.classList.toggle('fullscreen', goingFs);
        if (btn) btn.textContent = goingFs ? '🗗 Zmenšit' : '⛶ Celá obrazovka';
        if (goingFs && box.requestFullscreen) {
            box.requestFullscreen().catch(() => {});
        } else if (!goingFs && document.fullscreenElement && document.exitFullscreen) {
            document.exitFullscreen().catch(() => {});
        }
    }

    const ALLOWED_EXTS = ['.html', '.htm', '.css', '.js'];

    const CSS_BLOCK_RULES = [
        { id: 'css_js_url', msg: 'Zakázané javascript: URL v CSS', re: /url\s*\(\s*['"]?\s*javascript:/i }
    ];
    const CSS_WARN_RULES = [
        { id: 'css_ext_import', msg: 'Externí @import v CSS – může být blokováno CSP sandboxem', re: /@import\s+(?:url\s*\()?\s*['"]?https?:\/\//i }
    ];

    function getFileExt(name) {
        const lower = String(name || '').toLowerCase();
        const dot = lower.lastIndexOf('.');
        return dot >= 0 ? lower.slice(dot) : '';
    }

    function normalizeRelPath(p) {
        return String(p || '')
            .replace(/\\/g, '/')
            .replace(/^\/+/, '')
            .split('/')
            .filter(seg => seg && seg !== '.')
            .join('/');
    }

    function resolveRelativePath(baseHtmlPath, ref) {
        let cleanRef = String(ref || '').split('#')[0].split('?')[0].trim();
        try { cleanRef = decodeURIComponent(cleanRef); } catch (_) {}
        cleanRef = cleanRef.replace(/\\/g, '/');
        if (!cleanRef || /^(?:https?:|data:|blob:|javascript:|mailto:|\/\/)/i.test(cleanRef)) return null;
        const baseParts = normalizeRelPath(baseHtmlPath).split('/');
        baseParts.pop(); // directory of HTML file
        const refParts = cleanRef.replace(/^\/+/, '').split('/');
        const stack = cleanRef.startsWith('/') ? [] : baseParts;
        for (const seg of refParts) {
            if (!seg || seg === '.') continue;
            if (seg === '..') {
                if (stack.length) stack.pop();
            } else {
                stack.push(seg);
            }
        }
        return stack.join('/');
    }

    function stripCommonRootPrefix(items) {
        if (!items.length) return { folderName: '', items };
        const splitPaths = items.map(it => normalizeRelPath(it.rawPath).split('/'));
        const hasNested = splitPaths.every(parts => parts.length > 1);
        const firstRoot = splitPaths[0][0];
        if (hasNested && firstRoot && splitPaths.every(parts => parts[0] === firstRoot)) {
            return {
                folderName: firstRoot,
                items: items.map((it, idx) => ({
                    rawPath: it.rawPath,
                    relPath: splitPaths[idx].slice(1).join('/'),
                    file: it.file
                }))
            };
        }
        return {
            folderName: '',
            items: items.map((it, idx) => ({
                rawPath: it.rawPath,
                relPath: splitPaths[idx].join('/'),
                file: it.file
            }))
        };
    }

    function scanTextWithRules(text, blockRules, warnRules, fileLabel) {
        const findings = [];
        let status = 'pass';
        const prefix = fileLabel ? `${fileLabel}: ` : '';
        blockRules.forEach(r => {
            const m = text.match(r.re);
            if (m) {
                const line = text.slice(0, m.index || 0).split('\n').length;
                findings.push({ severity: 'block', rule: r.id, line, file: fileLabel || '', message: prefix + r.msg });
                status = 'blocked';
            }
        });
        warnRules.forEach(r => {
            const m = text.match(r.re);
            if (m) {
                const line = text.slice(0, m.index || 0).split('\n').length;
                findings.push({ severity: 'warn', rule: r.id, line, file: fileLabel || '', message: prefix + r.msg });
                if (status === 'pass') status = 'warn';
            }
        });
        return { status, findings };
    }

    function scanHtmlContent(text, fileLabel) {
        return scanTextWithRules(text, BLOCK_RULES, WARN_RULES, fileLabel);
    }

    function scanBundleEntry(entry) {
        if (entry.ext === '.css') {
            return scanTextWithRules(entry.text, CSS_BLOCK_RULES, CSS_WARN_RULES, entry.relPath);
        }
        if (entry.ext === '.js') {
            return scanTextWithRules(entry.text, BLOCK_RULES, WARN_RULES, entry.relPath);
        }
        return scanHtmlContent(entry.text, entry.relPath);
    }

    function looksLikeHtml(text) {
        return /<\s*(?:!doctype\s+html|html|head|body|div|canvas|svg|script|style)\b/i.test(text);
    }

    function pickDefaultEntry(entries) {
        const htmls = entries.filter(e => e.ext === '.html' || e.ext === '.htm');
        if (!htmls.length) return '';
        const depth = (p) => p.split('/').length;
        const byDepthThenName = (a, b) => (depth(a.relPath) - depth(b.relPath)) || a.relPath.localeCompare(b.relPath);
        const sorted = htmls.slice().sort(byDepthThenName);
        const base = (p) => p.split('/').pop().toLowerCase();
        return (
            sorted.find(e => base(e.relPath) === 'index.html')?.relPath ||
            sorted.find(e => base(e.relPath) === 'index.htm')?.relPath ||
            sorted[0].relPath
        );
    }

    function extractHtmlTitle(html) {
        const m = String(html || '').match(/<title[^>]*>([^<]{2,120})<\/title>/i);
        return m ? m[1].trim() : '';
    }

    function escapeInlineScriptEnd(js) {
        return String(js || '').replace(/<\/script/gi, '<\\/script');
    }

    function escapeInlineStyleEnd(css) {
        return String(css || '').replace(/<\/style/gi, '<\\/style');
    }

    function buildAutoMappedArtifact() {
        if (!bundleEntries.length) {
            return { html: '', mapRows: [], missingRefs: [], totalBytes: 0, entryLabel: '', fileName: 'artifact.html' };
        }

        const entryMap = new Map();
        const entryMapLower = new Map();
        bundleEntries.forEach(e => {
            entryMap.set(e.relPath, e);
            entryMapLower.set(e.relPath.toLowerCase(), e);
        });

        const lookupAsset = (basePath, ref, expectedExt) => {
            const resolved = resolveRelativePath(basePath, ref);
            if (!resolved) return { resolved: null, entry: null };
            let cleanRef = String(ref || '').split('#')[0].split('?')[0].trim();
            try { cleanRef = decodeURIComponent(cleanRef); } catch (_) {}
            cleanRef = normalizeRelPath(cleanRef.replace(/^\.\//, ''));
            const matchExt = (e) => !expectedExt || e.ext === expectedExt;

            // 1. Exact relative match from basePath
            let hit = entryMap.get(resolved) || entryMapLower.get(resolved.toLowerCase()) || null;
            if (hit && matchExt(hit)) return { resolved, entry: hit };

            // 2. Root-relative match (handles index.html in subfolder referencing root css/js)
            if (cleanRef) {
                hit = entryMap.get(cleanRef) || entryMapLower.get(cleanRef.toLowerCase()) || null;
                if (hit && matchExt(hit)) return { resolved, entry: hit };
            }

            // 3. Unique suffix match (handles assets nested deeper in subfolders)
            const targetSuffix = ('/' + (cleanRef || resolved)).toLowerCase();
            const suffixHits = bundleEntries.filter(e => matchExt(e) && ('/' + e.relPath.toLowerCase()).endsWith(targetSuffix));
            if (suffixHits.length === 1) return { resolved, entry: suffixHits[0] };

            // 4. Unique basename match (e.g. "style.css" -> "assets/css/style.css")
            const baseName = (cleanRef || resolved).split('/').pop().toLowerCase();
            if (baseName) {
                const baseHits = bundleEntries.filter(e => matchExt(e) && e.relPath.split('/').pop().toLowerCase() === baseName);
                if (baseHits.length === 1) return { resolved, entry: baseHits[0] };
            }

            return { resolved, entry: null };
        };

        const inlineCssImports = (cssEntry, seen) => {
            const visited = seen || new Set([cssEntry.relPath]);
            return String(cssEntry.text || '').replace(
                /@import\s+(?:url\s*\(\s*)?(['"]?)([^'")\s]+)\1\s*\)?\s*;/gi,
                (full, _q, impRef) => {
                    const { resolved, entry } = lookupAsset(cssEntry.relPath, impRef, '.css');
                    if (!resolved || !entry || visited.has(entry.relPath)) return full;
                    visited.add(entry.relPath);
                    mappedSet.add(entry.relPath);
                    return `/* mapped @import: ${escapeHtml(entry.relPath)} */\n${inlineCssImports(entry, visited)}`;
                }
            );
        };

        const mappedSet = new Set();
        const missingRefs = [];
        const mapRows = [];
        const htmls = bundleEntries.filter(e => e.ext === '.html' || e.ext === '.htm');
        const entryObj = entryMap.get(bundleEntryPath) || htmls[0] || null;
        let html = '';
        let entryLabel = '';
        let fileName = 'artifact.html';

        if (entryObj) {
            entryLabel = entryObj.relPath;
            html = entryObj.text;
            fileName = (bundleFolderName ? bundleFolderName : entryObj.relPath.replace(/\.[^.]+$/, ''))
                .replace(/[^a-z0-9_-]/gi, '-') + '.html';
            mapRows.push({ path: entryObj.relPath, ext: entryObj.ext, size: entryObj.size, kind: 'entry', badge: 'ENTRY' });

            // Inline <link ... rel="stylesheet" ... href="...css">
            const linkRe = /<link\b[^>]*>/gi;
            html = html.replace(linkRe, (tag) => {
                if (!/\brel\s*=\s*['"]?[^'">]*stylesheet/i.test(tag)) return tag;
                const hm = tag.match(/\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
                const href = hm ? (hm[1] ?? hm[2] ?? hm[3] ?? '') : '';
                if (!href) return tag;
                const { resolved, entry } = lookupAsset(entryObj.relPath, href, '.css');
                if (!resolved) return tag;
                if (entry && entry.ext === '.css') {
                    mappedSet.add(entry.relPath);
                    const cssInlined = inlineCssImports(entry, new Set([entry.relPath]));
                    return `<style data-vsargan-mapped="${escapeHtml(entry.relPath)}">\n${escapeInlineStyleEnd(cssInlined)}\n</style>`;
                }
                if (/\.css$/i.test(resolved)) missingRefs.push(href);
                return tag;
            });

            // Inline <script ... src="...js"></script>
            const scriptRe = /<script\b([^>]*?)\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))([^>]*)>\s*<\/script>/gi;
            html = html.replace(scriptRe, (full, before, q1, q2, q3, after) => {
                const src = q1 ?? q2 ?? q3 ?? '';
                if (!src) return full;
                const { resolved, entry } = lookupAsset(entryObj.relPath, src, '.js');
                if (!resolved) return full;
                if (entry && entry.ext === '.js') {
                    mappedSet.add(entry.relPath);
                    const attrs = `${before} ${after}`.trim();
                    const typeMatch = attrs.match(/\btype\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
                    const typeAttr = typeMatch ? ` type="${escapeHtml(typeMatch[1] ?? typeMatch[2] ?? typeMatch[3])}"` : '';
                    return `<script${typeAttr} data-vsargan-mapped="${escapeHtml(entry.relPath)}">\n${escapeInlineScriptEnd(entry.text)}\n</script>`;
                }
                if (/\.js$/i.test(resolved)) missingRefs.push(src);
                return full;
            });
        } else {
            // Only CSS/JS uploaded -> generate a clean minimal HTML5 shell
            const shellTitle = escapeHtml(
                (document.getElementById('up-title')?.value || '').trim() ||
                bundleFolderName ||
                bundleEntries[0].relPath
            );
            entryLabel = '(auto-generated index.html)';
            fileName = ((bundleFolderName || 'custom-artifact').replace(/[^a-z0-9_-]/gi, '-')) + '.html';
            html = `<!DOCTYPE html>\n<html lang="cs">\n<head>\n<meta charset="UTF-8">\n<meta name="viewport" content="width=device-width, initial-scale=1.0">\n<title>${shellTitle}</title>\n</head>\n<body>\n<div id="app"></div>\n</body>\n</html>`;
            mapRows.push({ path: 'index.html (auto)', ext: '.html', size: html.length, kind: 'entry', badge: 'AUTO SHELL' });
        }

        // Collect CSS/JS assets: referenced vs unreferenced
        const cssJs = bundleEntries.filter(e => e.ext === '.css' || e.ext === '.js');
        const autoCss = [];
        const autoJs = [];
        cssJs.forEach(e => {
            if (mappedSet.has(e.relPath)) {
                mapRows.push({ path: e.relPath, ext: e.ext, size: e.size, kind: 'ok', badge: 'NAMAPOVÁNO' });
            } else if (bundleAutoInjectUnref || !entryObj) {
                if (e.ext === '.css') autoCss.push(e);
                else autoJs.push(e);
                mapRows.push({ path: e.relPath, ext: e.ext, size: e.size, kind: 'auto', badge: 'AUTO-VLOŽENO' });
            } else {
                mapRows.push({ path: e.relPath, ext: e.ext, size: e.size, kind: 'skip', badge: 'NEPOUŽITO' });
            }
        });

        if (autoCss.length) {
            const styleTags = autoCss.map(e => `<style data-vsargan-auto="${escapeHtml(e.relPath)}">\n${escapeInlineStyleEnd(e.text)}\n</style>`).join('\n');
            if (/<\/head>/i.test(html)) html = html.replace(/<\/head>/i, () => `${styleTags}\n</head>`);
            else html = `${styleTags}\n${html}`;
        }
        if (autoJs.length) {
            const scriptTags = autoJs.map(e => `<script data-vsargan-auto="${escapeHtml(e.relPath)}">\n${escapeInlineScriptEnd(e.text)}\n</script>`).join('\n');
            if (/<\/body>/i.test(html)) html = html.replace(/<\/body>/i, () => `${scriptTags}\n</body>`);
            else html = `${html}\n${scriptTags}`;
        }

        const totalBytes = bundleEntries.reduce((sum, e) => sum + e.size, 0);
        return { html, mapRows, missingRefs, totalBytes, entryLabel, fileName };
    }

    function renderBundleMapBox(built) {
        const box = document.getElementById('bundle-map-box');
        if (!box) return;
        if (!bundleEntries.length) {
            box.hidden = true;
            box.innerHTML = '';
            return;
        }
        box.hidden = false;
        const htmlFiles = bundleEntries.filter(e => e.ext === '.html' || e.ext === '.htm');
        const cntCss = bundleEntries.filter(e => e.ext === '.css').length;
        const cntJs = bundleEntries.filter(e => e.ext === '.js').length;

        const entryRow = htmlFiles.length > 1
            ? `<div class="bundle-map-row">
                <label for="bundle-entry-select">Vstupní HTML:</label>
                <select id="bundle-entry-select" class="bundle-entry-select">${
                    htmlFiles.map(h => `<option value="${escapeHtml(h.relPath)}"${h.relPath === bundleEntryPath ? ' selected' : ''}>${escapeHtml(h.relPath)}</option>`).join('')
                }</select>
               </div>`
            : '';

        const autoToggle = bundleEntries.some(e => (e.ext === '.css' || e.ext === '.js') && built.mapRows.some(r => r.path === e.relPath && (r.kind === 'auto' || r.kind === 'skip')))
            ? `<div class="bundle-map-row">
                <label style="display:flex;align-items:center;gap:0.45rem;cursor:pointer;">
                    <input type="checkbox" id="bundle-auto-inject"${bundleAutoInjectUnref ? ' checked' : ''}>
                    Automaticky vložit nepřipojené .css / .js do výsledného HTML
                </label>
               </div>`
            : '';

        const rowsHtml = built.mapRows.map(r =>
            `<div class="bundle-file-item">
                <span class="bf-path">${escapeHtml(r.path)}</span>
                <span class="bf-badges">
                    <span style="color:#7f94b5;">${escapeHtml(formatBytes(r.size))}</span>
                    <span class="bf-tag ${escapeHtml(r.kind)}">${escapeHtml(r.badge)}</span>
                </span>
            </div>`
        ).join('');

        const missingHtml = built.missingRefs.map(ref =>
            `<div class="bundle-file-item">
                <span class="bf-path">${escapeHtml(ref)}</span>
                <span class="bf-badges"><span class="bf-tag miss">CHYBÍ VE SLOŽCE</span></span>
            </div>`
        ).join('');

        const ignoredNote = bundleIgnored.length
            ? `<div class="bundle-note">ℹ️ Ignorováno ${bundleIgnored.length} nepodporovaných souborů: ${escapeHtml(bundleIgnored.slice(0, 4).join(', '))}${bundleIgnored.length > 4 ? '…' : ''}</div>`
            : '';

        box.innerHTML = `
            <div class="bundle-map-head">
                <span class="bundle-map-title">🗺️ Auto-mapování${bundleFolderName ? ': ' + escapeHtml(bundleFolderName) : ''} · ${htmlFiles.length} HTML · ${cntCss} CSS · ${cntJs} JS (${escapeHtml(formatBytes(built.totalBytes))})</span>
                <button type="button" class="bundle-clear-btn" id="bundle-clear-btn">✕ Odebrat</button>
            </div>
            ${entryRow}
            ${autoToggle}
            <div class="bundle-file-list">${rowsHtml}${missingHtml}</div>
            ${ignoredNote}
        `;

        box.querySelector('#bundle-entry-select')?.addEventListener('change', (ev) => {
            bundleEntryPath = ev.target.value;
            rebuildAndAuditBundle();
        });
        box.querySelector('#bundle-auto-inject')?.addEventListener('change', (ev) => {
            bundleAutoInjectUnref = Boolean(ev.target.checked);
            rebuildAndAuditBundle();
        });
        box.querySelector('#bundle-clear-btn')?.addEventListener('click', () => {
            bundleEntries = [];
            bundleIgnored = [];
            bundleFolderName = '';
            bundleEntryPath = '';
            selectedFile = null;
            selectedHtmlText = '';
            selectedScan = null;
            const lbl = document.getElementById('file-selected-lbl');
            if (lbl) lbl.textContent = 'Přetáhni složku nebo *.html / *.css / *.js sem (max. 4 MB)';
            renderBundleMapBox({ mapRows: [], missingRefs: [] });
            renderAuditBox(null, '');
        });
    }

    function rebuildAndAuditBundle() {
        const lbl = document.getElementById('file-selected-lbl');
        if (!bundleEntries.length) {
            selectedFile = null;
            selectedHtmlText = '';
            selectedScan = null;
            if (lbl) lbl.textContent = 'Přetáhni složku nebo *.html / *.css / *.js sem (max. 4 MB)';
            renderBundleMapBox({ mapRows: [], missingRefs: [] });
            renderAuditBox(null, '');
            return;
        }

        const built = buildAutoMappedArtifact();
        const combinedFindings = [];
        let overallStatus = 'pass';
        bundleEntries.forEach(entry => {
            const sc = scanBundleEntry(entry);
            sc.findings.forEach(f => combinedFindings.push(f));
            if (sc.status === 'blocked') overallStatus = 'blocked';
            else if (sc.status === 'warn' && overallStatus === 'pass') overallStatus = 'warn';
        });

        const bundledBytes = new Blob([built.html], { type: 'text/html;charset=utf-8' });
        if (bundledBytes.size > MAX_BYTES) {
            selectedFile = null;
            selectedHtmlText = '';
            selectedScan = null;
            if (lbl) lbl.textContent = `❌ Výsledný balíček je příliš velký (${formatBytes(bundledBytes.size)})`;
            renderBundleMapBox(built);
            renderAuditBox(null, 'Výsledný sloučený artefakt přesahuje limit 4 MB.');
            return;
        }

        selectedHtmlText = built.html;
        selectedFile = new File([bundledBytes], built.fileName, { type: 'text/html' });
        selectedScan = { status: overallStatus, findings: combinedFindings };

        if (lbl) {
            lbl.textContent = bundleEntries.length === 1
                ? `📄 ${bundleEntries[0].relPath} (${formatBytes(bundleEntries[0].size)})`
                : `🗂️ ${bundleFolderName || 'Balíček'} — ${bundleEntries.length} souborů → ${built.fileName} (${formatBytes(bundledBytes.size)})`;
        }

        // Auto-fill title when empty
        const titleInput = document.getElementById('up-title');
        if (titleInput && !titleInput.value.trim() && !editingItem) {
            const entryObj = bundleEntries.find(e => e.relPath === bundleEntryPath);
            const guess = extractHtmlTitle(entryObj?.text) || bundleFolderName || bundleEntries[0].relPath.replace(/\.[^.]+$/, '');
            if (guess && guess.length >= 3) titleInput.value = guess.slice(0, 120);
        }

        renderBundleMapBox(built);
        renderAuditBox(selectedScan, '');
    }

    function renderAuditBox(scan, errMsg) {
        const box = document.getElementById('upload-audit-box');
        const submitBtn = document.getElementById('upload-submit-btn');
        if (!box) return;

        if (errMsg) {
            box.className = 'audit-box blocked';
            box.innerHTML = `<b>⛔ Chyba souboru:</b> ${escapeHtml(errMsg)}`;
            if (submitBtn) submitBtn.disabled = true;
            return;
        }
        if (!scan) {
            box.className = 'audit-box';
            box.innerHTML = '';
            if (submitBtn) submitBtn.disabled = false;
            return;
        }
        if (scan.status === 'pass') {
            box.className = 'audit-box pass';
            box.innerHTML = `<b>✅ Bezpečnostní kontrola: PASS</b><br>Nenalezeny žádné nebezpečné vzory (zkontrolováno ${bundleEntries.length || 1} souborů). Artefakt bude spouštěn přísně v &lt;iframe sandbox="allow-scripts"&gt; bez allow-same-origin.`;
            if (submitBtn) submitBtn.disabled = false;
        } else if (scan.status === 'warn') {
            box.className = 'audit-box warn';
            box.innerHTML = `<b>⚠️ Bezpečnostní kontrola: VAROVÁNÍ (${scan.findings.length})</b><br>` +
                scan.findings.map(f => `• Řádek ${f.line}: ${escapeHtml(f.message)}`).join('<br>') +
                `<br><span style="opacity:.85;">Lze nahrát — artefakt poběží izolovaně bez přístupu ke cookies a localStorage.</span>`;
            if (submitBtn) submitBtn.disabled = false;
        } else {
            box.className = 'audit-box blocked';
            box.innerHTML = `<b>🛑 Nahrání ZABLOKOVÁNO (${scan.findings.length} kritických nálezů)</b><br>` +
                scan.findings.map(f => `• [${f.severity.toUpperCase()}] Řádek ${f.line}: ${escapeHtml(f.message)}`).join('<br>');
            if (submitBtn) submitBtn.disabled = true;
        }
    }

    async function handleFilesSelected(rawItems) {
        const msg = document.getElementById('upload-msg');
        if (msg) msg.textContent = '';

        const list = (rawItems || []).filter(it => it && it.file);
        if (!list.length) {
            bundleEntries = [];
            bundleIgnored = [];
            bundleFolderName = '';
            bundleEntryPath = '';
            rebuildAndAuditBundle();
            return;
        }

        const { folderName, items } = stripCommonRootPrefix(list);
        const accepted = [];
        const ignored = [];
        let totalRawBytes = 0;

        for (const it of items) {
            const ext = getFileExt(it.relPath);
            if (!ALLOWED_EXTS.includes(ext)) {
                ignored.push(it.relPath);
                continue;
            }
            if (it.file.size === 0) {
                ignored.push(`${it.relPath} (prázdný)`);
                continue;
            }
            totalRawBytes += it.file.size;
            accepted.push({ relPath: it.relPath, ext, file: it.file });
        }

        if (!accepted.length) {
            bundleEntries = [];
            bundleIgnored = ignored;
            bundleFolderName = folderName;
            bundleEntryPath = '';
            renderBundleMapBox({ mapRows: [], missingRefs: [] });
            renderAuditBox(null, 'Nenalezeny žádné podporované soubory (.html, .htm, .css, .js).');
            return;
        }

        if (totalRawBytes > MAX_BYTES) {
            bundleEntries = [];
            bundleIgnored = ignored;
            bundleFolderName = folderName;
            bundleEntryPath = '';
            renderBundleMapBox({ mapRows: [], missingRefs: [] });
            renderAuditBox(null, `Celková velikost souborů (${formatBytes(totalRawBytes)}) přesahuje limit 4 MB.`);
            return;
        }

        const loaded = [];
        for (const a of accepted) {
            const text = await a.file.text();
            if ((a.ext === '.html' || a.ext === '.htm') && !looksLikeHtml(text)) {
                ignored.push(`${a.relPath} (neplatné HTML)`);
                continue;
            }
            loaded.push({ relPath: a.relPath, ext: a.ext, size: a.file.size, text, file: a.file });
        }

        if (!loaded.length) {
            bundleEntries = [];
            bundleIgnored = ignored;
            renderBundleMapBox({ mapRows: [], missingRefs: [] });
            renderAuditBox(null, 'Žádný soubor neobsahuje platný kód HTML/CSS/JS.');
            return;
        }

        bundleFolderName = folderName;
        bundleEntries = loaded;
        bundleIgnored = ignored;
        bundleEntryPath = pickDefaultEntry(loaded);
        rebuildAndAuditBundle();
    }

    async function collectDroppedItems(dataTransfer) {
        const dtItems = dataTransfer?.items;
        if (dtItems && dtItems.length && typeof dtItems[0].webkitGetAsEntry === 'function') {
            const entries = [];
            for (const item of dtItems) {
                const ent = item.webkitGetAsEntry();
                if (ent) entries.push(ent);
            }
            if (entries.length) {
                const out = [];
                const walk = async (entry, prefix) => {
                    if (entry.isFile) {
                        const file = await new Promise((res, rej) => entry.file(res, rej));
                        out.push({ rawPath: prefix + entry.name, file });
                    } else if (entry.isDirectory) {
                        const reader = entry.createReader();
                        const readAll = () => new Promise((res, rej) => {
                            const acc = [];
                            const next = () => reader.readEntries(batch => {
                                if (!batch.length) res(acc);
                                else { acc.push(...batch); next(); }
                            }, rej);
                            next();
                        });
                        const children = await readAll();
                        for (const ch of children) await walk(ch, `${prefix}${entry.name}/`);
                    }
                };
                for (const ent of entries) await walk(ent, '');
                return out;
            }
        }
        const files = Array.from(dataTransfer?.files || []);
        return files.map(file => ({ rawPath: file.webkitRelativePath || file.name, file }));
    }

    async function handleFileSelected(file) {
        if (!file) return handleFilesSelected([]);
        return handleFilesSelected([{ rawPath: file.webkitRelativePath || file.name, file }]);
    }

    function openUploadModal() {
        setTab('publish', true);
    }

    function closeUploadModal() {
        setTab('user', true);
    }

    async function submitUpload(e) {
        e.preventDefault();
        const title = (document.getElementById('up-title')?.value || '').trim();
        const desc = (document.getElementById('up-desc')?.value || '').trim();
        const author = (document.getElementById('up-author')?.value || '').trim() || 'Anonym';
        const tagsRaw = (document.getElementById('up-tags')?.value || '').trim();
        const tags = tagsRaw.split(',').map(x => x.trim()).filter(Boolean).slice(0, 8);
        const msg = document.getElementById('upload-msg');
        const submitBtn = document.getElementById('upload-submit-btn');

        const setMsg = (txt, col) => { if (msg) { msg.textContent = txt; msg.style.color = col; } };

        if (title.length < 3) return setMsg('Název musí mít alespoň 3 znaky.', '#ff007f');
        if (desc.length < 10) return setMsg('Popis musí mít alespoň 10 znaků.', '#ff007f');
        if (!editingItem && (!selectedFile || !selectedHtmlText)) return setMsg('Vyber platný .html soubor.', '#ff007f');
        if (selectedScan && selectedScan.status === 'blocked') {
            return setMsg('Soubor neprošel bezpečnostní kontrolou.', '#ff007f');
        }

        if (submitBtn) submitBtn.disabled = true;
        setMsg(editingItem ? '⏳ Ukládám změny artefaktu...' : '⏳ Odesílám a kontroluji artefakt...', '#00f0ff');

        // Edit / Overwrite flow
        if (editingItem) {
            const target = editingItem;
            if (target._local_only) {
                try {
                    const updated = Object.assign({}, target, {
                        title,
                        description: desc,
                        author,
                        tags,
                        updated_at: new Date().toISOString(),
                        file_size: selectedFile ? selectedFile.size : target.file_size,
                        security_status: selectedScan ? selectedScan.status : target.security_status,
                        security_findings: selectedScan ? selectedScan.findings : target.security_findings,
                        _html_content: selectedHtmlText || target._html_content,
                    });
                    await idbPut(updated);
                    allItems = allItems.map(x => x.slug === target.slug ? updated : x);
                    refreshUI();
                    cancelEditArtifact();
                    setTab(updated.source === 'argan' ? 'argan' : 'user', true);
                    setMsg('✅ Lokální artefakt přepsán!', '#39ff14');
                    return;
                } catch (err) {
                    setMsg('Chyba ukládání: ' + (err.message || err), '#ff007f');
                    if (submitBtn) submitBtn.disabled = false;
                    return;
                }
            }
            try {
                const fd = new FormData();
                fd.append('title', title);
                fd.append('description', desc);
                fd.append('author', author);
                fd.append('tags', tags.join(','));
                if (selectedFile) fd.append('file', selectedFile);
                const res = await fetch(`/api/artifacts/${encodeURIComponent(target.slug)}/update`, {
                    method: 'POST',
                    credentials: 'same-origin',
                    body: fd
                });
                const data = await res.json().catch(() => ({}));
                if (res.ok && data.ok && data.item) {
                    allItems = allItems.map(x => x.slug === data.item.slug ? data.item : x);
                    allItems = ensureSzFirst(allItems, false);
                    refreshUI();
                    cancelEditArtifact();
                    setTab(data.item.source === 'argan' ? 'argan' : 'user', true);
                    setMsg('✅ Artefakt úspěšně přepsán!', '#39ff14');
                    return;
                }
                if (data.security_findings) renderAuditBox({ status: 'blocked', findings: data.security_findings }, '');
                setMsg(data.error || `Chyba přepsání (HTTP ${res.status}).`, '#ff007f');
                if (submitBtn) submitBtn.disabled = false;
                return;
            } catch (err) {
                setMsg('Chyba spojení: ' + (err.message || err), '#ff007f');
                if (submitBtn) submitBtn.disabled = false;
                return;
            }
        }

        if (apiMode === 'live') {
            try {
                const fd = new FormData();
                fd.append('title', title);
                fd.append('description', desc);
                fd.append('author', author);
                fd.append('tags', tags.join(','));
                fd.append('file', selectedFile);

                const res = await fetch('/api/artifacts/upload', { method: 'POST', credentials: 'same-origin', body: fd });
                const data = await res.json().catch(() => ({}));
                if (res.ok && data.ok && data.item) {
                    allItems = allItems.filter(x => x.slug !== data.item.slug);
                    allItems.push(data.item);
                    ownedSlugs.add(data.item.slug);
                    allItems = ensureSzFirst(allItems, false);
                    refreshUI();
                    const isArg = data.item.source === 'argan';
                    setTab(isArg ? 'argan' : 'user', true);
                    setMsg(
                        isArg
                            ? '⚡ Artefakt publikován jako ADMIN do sekce Argan Made!'
                            : '✅ Artefakt publikován do sekce User Made!',
                        '#39ff14'
                    );
                    resetUploadForm();
                    refreshPublishAdminUi();
                    return;
                }
                if (res.status === 400) {
                    if (data.security_findings) {
                        renderAuditBox({ status: 'blocked', findings: data.security_findings }, '');
                    }
                    setMsg(data.error || 'Upload zamítnut backendem.', '#ff007f');
                    if (submitBtn) submitBtn.disabled = false;
                    return;
                }
            } catch (_) {}
        }

        try {
            const safeSlug = 'local-' + title.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 32) + '-' + Date.now().toString(36);
            const nowIso = new Date().toISOString();
            const item = {
                slug: safeSlug,
                title,
                description: desc,
                author,
                source: isAdminUser ? 'argan' : 'community',
                tags,
                status: 'approved',
                featured: false,
                file_size: selectedFile.size,
                security_status: selectedScan ? selectedScan.status : 'pass',
                security_findings: selectedScan ? selectedScan.findings : [],
                created_at: nowIso,
                updated_at: nowIso,
                _local_only: true,
                _html_content: selectedHtmlText
            };
            await idbPut(item);
            allItems.push(item);
            allItems = ensureSzFirst(allItems, false);
            refreshUI();
            setTab(isAdminUser ? 'argan' : 'user', true);
            setMsg(
                isAdminUser
                    ? '⚡ Uloženo lokálně jako ADMIN do Argan Made (přežije reload).'
                    : '✅ Uloženo lokálně v prohlížeči (přežije reload). Sdílí se serverově po nasazení backend patche.',
                '#ffbe0b'
            );
            resetUploadForm();
        } catch (err) {
            setMsg('Chyba ukládání: ' + (err && err.message ? err.message : err), '#ff007f');
            if (submitBtn) submitBtn.disabled = false;
        }
    }

    function resetUploadForm(keepEdit) {
        const f = document.getElementById('upload-form');
        if (f && !keepEdit) f.reset();
        selectedFile = null;
        selectedHtmlText = '';
        selectedScan = null;
        bundleEntries = [];
        bundleIgnored = [];
        bundleFolderName = '';
        bundleEntryPath = '';
        bundleAutoInjectUnref = true;
        const lbl = document.getElementById('file-selected-lbl');
        if (lbl) lbl.textContent = keepEdit ? 'Volitelně přetáhni složku nebo *.html / *.css / *.js pro přepsání (max. 4 MB)' : 'Přetáhni složku nebo *.html / *.css / *.js sem (max. 4 MB)';
        renderBundleMapBox({ mapRows: [], missingRefs: [] });
        renderAuditBox(null, '');
        const btn = document.getElementById('upload-submit-btn');
        if (btn) btn.disabled = false;
    }

    document.addEventListener('DOMContentLoaded', () => {
        if (window.ArganI18n && typeof window.ArganI18n.registerTranslations === 'function') {
            window.ArganI18n.registerTranslations([
                ['💎 Artefakty', '💎 Artifacts'],
                ['Artefakty', 'Artifacts'],
                ['Od Argan', 'By Argan'],
                ['Od komunity', 'From Community'],
                ['Nahrát HTML artefakt', 'Upload HTML Artifact']
            ]);
        }
        updateSidebarUser();
        window.addEventListener('arganSessionRestored', () => { updateSidebarUser(); loadOwnershipInfo(); });
        window.addEventListener('arganLangChanged', () => { updateSidebarUser(); refreshUI(); });
        window.addEventListener('popstate', applyRouteFromUrl);
        window.addEventListener('hashchange', applyRouteFromUrl);

        document.querySelectorAll('.apple-tab').forEach(btn => {
            btn.addEventListener('click', () => setTab(btn.dataset.tab, true));
        });
        window.addEventListener('resize', moveTabIndicator);
        if (document.fonts && document.fonts.ready) {
            document.fonts.ready.then(moveTabIndicator).catch(() => {});
        }
        document.getElementById('art-search')?.addEventListener('input', renderCards);
        document.getElementById('art-sort')?.addEventListener('change', renderCards);

        document.getElementById('upload-reset-btn')?.addEventListener('click', () => {
            cancelEditArtifact();
            const msg = document.getElementById('upload-msg');
            if (msg) msg.textContent = '';
        });
        document.getElementById('edit-cancel-btn')?.addEventListener('click', cancelEditArtifact);
        document.getElementById('viewer-dl-btn')?.addEventListener('click', () => downloadArtifact(activeViewerItem));
        document.getElementById('viewer-edit-btn')?.addEventListener('click', () => startEditArtifact(activeViewerItem));
        document.getElementById('upload-form')?.addEventListener('submit', submitUpload);

        const fileDrop = document.getElementById('file-drop-zone');
        const fileInp = document.getElementById('up-file');
        const folderInp = document.getElementById('up-folder');
        const pickFilesBtn = document.getElementById('pick-files-btn');
        const pickFolderBtn = document.getElementById('pick-folder-btn');
        if (pickFilesBtn && fileInp) {
            pickFilesBtn.addEventListener('click', (e) => { e.stopPropagation(); fileInp.click(); });
        }
        if (pickFolderBtn && folderInp) {
            pickFolderBtn.addEventListener('click', (e) => { e.stopPropagation(); folderInp.click(); });
        }
        if (fileDrop && fileInp) {
            fileDrop.addEventListener('click', (e) => {
                if (e.target && e.target.closest('button')) return;
                fileInp.click();
            });
            fileInp.addEventListener('change', () => {
                const arr = Array.from(fileInp.files || []).map(file => ({ rawPath: file.webkitRelativePath || file.name, file }));
                handleFilesSelected(arr);
                fileInp.value = '';
            });
            if (folderInp) {
                folderInp.addEventListener('change', () => {
                    const arr = Array.from(folderInp.files || []).map(file => ({ rawPath: file.webkitRelativePath || file.name, file }));
                    handleFilesSelected(arr);
                    folderInp.value = '';
                });
            }
            fileDrop.addEventListener('dragover', e => { e.preventDefault(); fileDrop.classList.add('drag'); });
            fileDrop.addEventListener('dragleave', () => fileDrop.classList.remove('drag'));
            fileDrop.addEventListener('drop', async e => {
                e.preventDefault();
                fileDrop.classList.remove('drag');
                const items = await collectDroppedItems(e.dataTransfer);
                if (items.length) handleFilesSelected(items);
            });
        }

        document.getElementById('viewer-close-btn')?.addEventListener('click', closeViewer);
        document.getElementById('viewer-fs-btn')?.addEventListener('click', toggleViewerFullscreen);

        document.getElementById('viewer-modal')?.addEventListener('click', e => {
            if (e.target && e.target.id === 'viewer-modal') closeViewer();
        });
        document.getElementById('upload-modal')?.addEventListener('click', e => {
            if (e.target && e.target.id === 'upload-modal') closeUploadModal();
        });
        window.addEventListener('keydown', e => {
            if (e.key === 'Escape') {
                if (document.getElementById('viewer-modal')?.classList.contains('open')) closeViewer();
                else if (document.getElementById('upload-modal')?.classList.contains('open')) closeUploadModal();
            }
        });

        // Set initial pill indicator immediately before API fetch finishes
        const initState = readUrlState();
        setTab(initState.tab, false);
        refreshUI();
        fetchCatalog();
    });
})();
