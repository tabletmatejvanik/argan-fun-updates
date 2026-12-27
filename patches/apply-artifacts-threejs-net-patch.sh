#!/usr/bin/env bash
set -euo pipefail

# Self-deleting, idempotent patch for argan.fun:
#   - Enables Three.js uploads (bumps ARTIFACTS_MAX_BYTES to 12 MB, moves `new Function(` to WARN)
#   - Adds network access columns on `artifacts` table (never touches users/scores):
#       allow_network, network_request_status, network_request_reason,
#       network_approved_by, network_approved_at (plus owner_id if missing)
#   - Exposes network fields in _artifact_row_to_dict()
#   - Updates /api/artifacts/<slug>/raw CSP based on allow_network (keeps sandbox allow-scripts WITHOUT allow-same-origin)
#   - Adds POST /api/artifacts/<slug>/request-network (for player/owner requests)
#   - Adds POST /api/admin/artifacts/<slug>/network (admin-only approve/allow/revoke/reject)
#   - Hooks /api/artifacts/upload to honor allow_network (admin only) or request_network (player)
#   - Backups app.py, checks py_compile, reloads Gunicorn via /proc, deletes itself on success

APP_PY="${ARGAN_APP_PY:-/projekty/argan/backend/app.py}"
SELF_PATH="$(readlink -f "$0" 2>/dev/null || printf '%s' "$0")"

if [[ ! -f "$APP_PY" ]]; then
  echo "ERROR: File not found: $APP_PY" >&2
  exit 1
fi

BACKUP="${APP_PY}.bak.$(date +%Y%m%d_%H%M%S)"
cp -a "$APP_PY" "$BACKUP"
echo "[1/4] Backup created: $BACKUP"

python3 - "$APP_PY" << 'PYEOF'
import re, sys

app_path = sys.argv[1]
src = open(app_path, "r", encoding="utf-8").read()
orig_len = len(src)

# 1) Bump max artifact upload size from 4 MB to 12 MB for Three.js bundles & textures
if "ARTIFACTS_MAX_BYTES = 4 * 1024 * 1024" in src:
    src = src.replace(
        "ARTIFACTS_MAX_BYTES = 4 * 1024 * 1024  # 4 MB",
        "ARTIFACTS_MAX_BYTES = 12 * 1024 * 1024  # 12 MB (Three.js bundles)",
        1,
    )
    print("[2/4] Bumped ARTIFACTS_MAX_BYTES to 12 MB.")

# 2) Move standalone `new Function(` from BLOCK_RULES to WARN_RULES so Three.js builds pass
old_block_rule = '("obfuscated_exec", "Podezřelé obfuskované spouštění kódu (eval/Function + atob)", r"(?:\\beval\\s*\\(\\s*atob\\b|\\bnew\\s+Function\\s*\\(|\\batob\\s*\\([^)]{120,})"),'
new_block_rule = '("obfuscated_exec", "Podezřelé obfuskované spouštění kódu (eval + atob)", r"(?:\\beval\\s*\\(\\s*atob\\b|\\batob\\s*\\([^)]{120,})"),'
if old_block_rule in src:
    src = src.replace(old_block_rule, new_block_rule, 1)
    warn_anchor = '("doc_write", "Použití document.write()", r"\\bdocument\\s*\\.\\s*write(?:ln)?\\s*\\("),'
    if warn_anchor in src and '"new_function"' not in src:
        src = src.replace(
            warn_anchor,
            '("new_function", "Použití new Function() (často ve Three.js / shaderech – ke kontrole)", r"\\bnew\\s+Function\\s*\\("),\n    ' + warn_anchor,
            1,
        )
    print("[2/4] Relaxed standalone new Function() to WARN for Three.js compatibility.")

# 2b) Allow admins to upload artifacts even when security scan flags warnings/blocked findings
old_sec_block = '''    sec_status, findings = _scan_artifact_html(html_text)
    if sec_status == "blocked":'''
new_sec_block = '''    sec_status, findings = _scan_artifact_html(html_text)
    _sec_sess = get_session_user()
    _sec_is_admin = bool(_sec_sess and (_sec_sess.get("is_admin") or str(_sec_sess.get("role") or "").lower() == "admin"))
    if sec_status == "blocked" and not _sec_is_admin:'''
if old_sec_block in src:
    src = src.replace(old_sec_block, new_sec_block, 1)
    print("[2/4] Enabled admin bypass for security findings on /api/artifacts/upload.")

old_upd_block = '''        sec_status, findings = _scan_artifact_html(html_text)
        if sec_status == "blocked":'''
new_upd_block = '''        sec_status, findings = _scan_artifact_html(html_text)
        if sec_status == "blocked" and not is_admin:'''
if old_upd_block in src:
    src = src.replace(old_upd_block, new_upd_block, 1)
    print("[2/4] Enabled admin bypass for security findings on /api/artifacts/<slug>/update.")

# 3) Update /api/artifacts/<slug>/raw CSP to support allow_network per artifact
old_csp = '''    # Defense-in-depth: strict sandbox WITHOUT allow-same-origin
    resp.headers["Content-Security-Policy"] = (
        "sandbox allow-scripts; default-src 'none'; "
        "script-src 'unsafe-inline'; style-src 'unsafe-inline' https://fonts.googleapis.com; "
        "font-src https://fonts.gstatic.com data:; img-src data: blob: https:; "
        "media-src data: blob:; connect-src 'none'; form-action 'none'; base-uri 'none';"
    )'''
new_csp = '''    # Defense-in-depth: strict sandbox WITHOUT allow-same-origin in BOTH modes
    _row_keys = row.keys()
    _allow_net = bool(row["allow_network"]) if "allow_network" in _row_keys else False
    if _allow_net:
        resp.headers["Content-Security-Policy"] = (
            "sandbox allow-scripts; default-src 'none'; "
            "script-src 'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval' https: data: blob:; "
            "style-src 'unsafe-inline' https: data:; "
            "font-src https: data:; img-src data: blob: https:; "
            "media-src data: blob: https:; connect-src https: wss: data: blob:; "
            "worker-src blob:; form-action 'none'; base-uri 'none';"
        )
    else:
        resp.headers["Content-Security-Policy"] = (
            "sandbox allow-scripts; default-src 'none'; "
            "script-src 'unsafe-inline' 'wasm-unsafe-eval' data: blob:; "
            "style-src 'unsafe-inline' https://fonts.googleapis.com; "
            "font-src https://fonts.gstatic.com data:; img-src data: blob: https:; "
            "media-src data: blob:; connect-src data: blob:; "
            "worker-src blob:; form-action 'none'; base-uri 'none';"
        )'''
if old_csp in src:
    src = src.replace(old_csp, new_csp, 1)
    print("[2/4] Updated /raw CSP to respect per-artifact allow_network flag.")

# 4) Hook /api/artifacts/upload to record allow_network (admin) / request_network (player)
marker = "ARGAN_PATCH_ARTIFACTS_THREEJS_NET_START"
if marker not in src:
    upload_needle = 'item = _artifact_row_to_dict(row)\n    _dump_artifacts_metadata_json()\n    notified = _notify_admin_new_artifact(item)'
    upload_hook = '''_ensure_artifact_threejs_net_cols()
    _sess_net = get_session_user()
    _up_is_admin = bool(_sess_net and (_sess_net.get("is_admin") or str(_sess_net.get("role") or "").lower() == "admin"))
    _req_allow_net = str(request.form.get("allow_network") or "").strip().lower() in ("1", "true", "yes", "on")
    _req_net = str(request.form.get("request_network") or "").strip().lower() in ("1", "true", "yes", "on")
    _net_reason = re.sub(r"\\s+", " ", str(request.form.get("network_reason") or "").strip())[:300]
    _allow_net_val = 1 if (_up_is_admin and _req_allow_net) else 0
    _net_status_val = "approved" if _allow_net_val else ("pending" if _req_net else "none")
    _net_by = (_sess_net.get("username") or "admin") if _allow_net_val and _sess_net else ""
    _net_at = datetime.utcnow().strftime("%Y-%m-%dT%H:%M:%SZ") if _allow_net_val else ""
    with sqlite3.connect(DB_PATH) as _conn_net:
        _conn_net.row_factory = sqlite3.Row
        _conn_net.execute(
            """UPDATE artifacts SET
                allow_network = ?, network_request_status = ?, network_request_reason = ?,
                network_approved_by = ?, network_approved_at = ?
               WHERE slug = ?""",
            (_allow_net_val, _net_status_val, _net_reason, _net_by, _net_at, slug),
        )
        if _sess_net:
            _conn_net.execute("UPDATE artifacts SET owner_id = ? WHERE slug = ? AND owner_id IS NULL", (_sess_net["id"], slug))
        _conn_net.commit()
        row = _conn_net.execute("SELECT * FROM artifacts WHERE slug = ?", (slug,)).fetchone()
    item = _artifact_row_to_dict(row)
    _dump_artifacts_metadata_json()
    notified = _notify_admin_new_artifact(item)'''
    if upload_needle in src:
        src = src.replace(upload_needle, upload_hook, 1)
        print("[2/4] Hooked /api/artifacts/upload for admin allow_network & player request_network.")

    # Also allow serving admin-uploaded files under argan/ or community/ via /raw
    raw_guard_old = 'if row["source"] != "community" or not row["file_path"]:'
    raw_guard_new = 'if not row["file_path"] or not str(row["file_path"]).startswith(("community/", "argan/")):'
    if raw_guard_old in src:
        src = src.replace(raw_guard_old, raw_guard_new, 1)

    patch_block = '''
# === ARGAN_PATCH_ARTIFACTS_THREEJS_NET_START ===
def _ensure_artifact_threejs_net_cols():
    with sqlite3.connect(DB_PATH) as conn:
        cols = [r[1] for r in conn.execute("PRAGMA table_info(artifacts)").fetchall()]
        alters = [
            ("owner_id", "ALTER TABLE artifacts ADD COLUMN owner_id INTEGER"),
            ("allow_network", "ALTER TABLE artifacts ADD COLUMN allow_network INTEGER NOT NULL DEFAULT 0"),
            ("network_request_status", "ALTER TABLE artifacts ADD COLUMN network_request_status TEXT NOT NULL DEFAULT 'none'"),
            ("network_request_reason", "ALTER TABLE artifacts ADD COLUMN network_request_reason TEXT NOT NULL DEFAULT ''"),
            ("network_approved_by", "ALTER TABLE artifacts ADD COLUMN network_approved_by TEXT DEFAULT ''"),
            ("network_approved_at", "ALTER TABLE artifacts ADD COLUMN network_approved_at TEXT DEFAULT ''"),
        ]
        changed = False
        for col, sql in alters:
            if col not in cols:
                conn.execute(sql)
                changed = True
        if changed:
            conn.commit()


_ensure_artifact_threejs_net_cols()

_orig_artifact_row_to_dict = _artifact_row_to_dict


def _artifact_row_to_dict(row) -> dict:
    d = _orig_artifact_row_to_dict(row)
    keys = row.keys()
    d["allow_network"] = bool(row["allow_network"]) if "allow_network" in keys else False
    d["network_request_status"] = (row["network_request_status"] if "network_request_status" in keys else "none") or "none"
    d["network_request_reason"] = (row["network_request_reason"] if "network_request_reason" in keys else "") or ""
    d["network_approved_by"] = (row["network_approved_by"] if "network_approved_by" in keys else "") or ""
    d["network_approved_at"] = (row["network_approved_at"] if "network_approved_at" in keys else "") or ""
    return d


def _notify_admin_network_request(slug: str, title: str, requester: str, reason: str):
    try:
        cfg = _load_local_mail_cfg() if "_load_local_mail_cfg" in globals() else None
        if not cfg:
            return False
        to_addr = cfg.get("admin_email") or cfg.get("from_email") or ""
        if not to_addr:
            return False
        subj = f"[argan.fun] Žádost o síťový přístup pro artefakt: {title}"
        body = (
            f"Hráč {requester} žádá o povolení síťového přístupu (Three.js CDN / API) pro artefakt:\\n\\n"
            f"Název: {title}\\nSlug: {slug}\\nDůvod: {reason or '(neuvedeno)'}\\n\\n"
            f"Schválit nebo zamítnout můžeš v admin panelu: https://argan.fun/admin.html\\n"
        )
        _smtp_send_email_message(cfg, to_addr, subj, body)
        return True
    except Exception:
        return False


@app.route("/api/artifacts/<slug>/request-network", methods=["POST"])
def api_artifacts_request_network(slug):
    sess_user = get_session_user()
    if not sess_user:
        return jsonify({"ok": False, "error": "Pro žádost o síťový přístup se přihlas."}), 401
    _ensure_artifact_threejs_net_cols()
    clean_slug = re.sub(r"[^a-z0-9-]+", "", str(slug or "").lower())[:64]
    data = request.get_json(force=True, silent=True) or {}
    reason = re.sub(r"\\s+", " ", str(data.get("reason") or request.form.get("reason") or "").strip())[:300]
    with sqlite3.connect(DB_PATH) as conn:
        conn.row_factory = sqlite3.Row
        row = conn.execute("SELECT * FROM artifacts WHERE slug = ?", (clean_slug,)).fetchone()
        if not row:
            return jsonify({"ok": False, "error": "Artefakt nenalezen."}), 404
        is_admin = bool(sess_user.get("is_admin")) or str(sess_user.get("role") or "").lower() == "admin"
        owner_id = row["owner_id"] if "owner_id" in row.keys() else None
        if not is_admin and owner_id is not None and int(owner_id) != int(sess_user["id"]):
            return jsonify({"ok": False, "error": "Žádost o síť může podat jen vlastník artefaktu nebo admin."}), 403
        now_iso = datetime.utcnow().strftime("%Y-%m-%dT%H:%M:%SZ")
        conn.execute(
            "UPDATE artifacts SET network_request_status = 'pending', network_request_reason = ?, updated_at = ? WHERE slug = ?",
            (reason, now_iso, clean_slug),
        )
        conn.commit()
        updated = conn.execute("SELECT * FROM artifacts WHERE slug = ?", (clean_slug,)).fetchone()
    _dump_artifacts_metadata_json()
    _notify_admin_network_request(clean_slug, updated["title"], sess_user.get("username") or "hráč", reason)
    return jsonify({"ok": True, "item": _artifact_row_to_dict(updated)}), 200


@app.route("/api/admin/artifacts/<slug>/network", methods=["POST"])
def api_admin_artifacts_network(slug):
    sess_user = get_session_user()
    is_admin = bool(sess_user and (sess_user.get("is_admin") or str(sess_user.get("role") or "").lower() == "admin"))
    if not is_admin:
        return jsonify({"ok": False, "error": "Vyžaduje oprávnění administrátora."}), 403
    _ensure_artifact_threejs_net_cols()
    clean_slug = re.sub(r"[^a-z0-9-]+", "", str(slug or "").lower())[:64]
    data = request.get_json(force=True, silent=True) or {}
    allow = bool(data.get("allow_network"))
    req_status = str(data.get("status") or ("approved" if allow else "rejected")).strip().lower()
    if req_status not in ("none", "pending", "approved", "rejected"):
        req_status = "approved" if allow else "rejected"
    now_iso = datetime.utcnow().strftime("%Y-%m-%dT%H:%M:%SZ")
    approver = (sess_user.get("username") or "admin") if allow else ""
    approved_at = now_iso if allow else ""
    with sqlite3.connect(DB_PATH) as conn:
        conn.row_factory = sqlite3.Row
        cur = conn.execute(
            """UPDATE artifacts SET
                allow_network = ?, network_request_status = ?,
                network_approved_by = ?, network_approved_at = ?, updated_at = ?
               WHERE slug = ?""",
            (1 if allow else 0, req_status, approver, approved_at, now_iso, clean_slug),
        )
        if cur.rowcount == 0:
            return jsonify({"ok": False, "error": "Artefakt nenalezen."}), 404
        conn.commit()
        updated = conn.execute("SELECT * FROM artifacts WHERE slug = ?", (clean_slug,)).fetchone()
    _dump_artifacts_metadata_json()
    return jsonify({"ok": True, "item": _artifact_row_to_dict(updated)}), 200
# === ARGAN_PATCH_ARTIFACTS_THREEJS_NET_END ===
'''
    m = re.search(r'^if\s+__name__\s*==\s*["\x27]__main__["\x27]\s*:', src, re.M)
    if m:
        src = src[:m.start()] + "\n" + patch_block + "\n" + src[m.start():]
    else:
        src = src.rstrip() + "\n" + patch_block + "\n"
    print("[2/4] Added Three.js + network request/admin approval endpoints.")
else:
    print("[2/4] Three.js network patch already present (skipped).")

if len(src) != orig_len:
    open(app_path, "w", encoding="utf-8").write(src)
    print(f"[2/4] Updated {app_path} (+{len(src)-orig_len} bytes).")
PYEOF

echo "[3/4] Checking Python syntax..."
if ! python3 -m py_compile "$APP_PY"; then
  echo "ERROR: py_compile failed! Restoring backup..." >&2
  cp -a "$BACKUP" "$APP_PY"
  exit 1
fi
echo "[3/4] Syntax OK."

echo "[4/4] Reloading Gunicorn (pure /proc lookup)..."
for piddir in /proc/[0-9]*; do
  pid="${piddir##*/}"
  [[ -r "$piddir/cmdline" ]] || continue
  cmd="$(tr '\0' ' ' < "$piddir/cmdline" 2>/dev/null || true)"
  if [[ "$cmd" == *gunicorn* ]] && [[ "$cmd" == *app* ]]; then
    ppid="$(awk '/^PPid:/{print $2}' "$piddir/status" 2>/dev/null || echo 0)"
    pcmd=""
    [[ -r "/proc/$ppid/cmdline" ]] && pcmd="$(tr '\0' ' ' < "/proc/$ppid/cmdline" 2>/dev/null || true)"
    if [[ "$pcmd" != *gunicorn* ]]; then
      echo "  Sending SIGHUP to Gunicorn master PID $pid"
      kill -HUP "$pid" || true
    fi
  fi
done
sleep 2


echo "[4b/4] Patching DEV, BETA & STABLE frontend CSS/JS for Three.js & network access..."
python3 - << 'PYFE'
import os

FE_ROOTS = [
    "/projekty/argan/frontend/dev",
    "/projekty/argan/frontend/beta",
    "/projekty/argan/frontend/stable",
    "/projekty/argan/frontend",
]

CSS_ADD = """
/* Three.js & Network access UI */
.sec-badge.net {
    top: auto;
    bottom: 10px;
    right: 10px;
    border-color: var(--acid);
    color: var(--acid);
    background: rgba(2, 16, 8, 0.9);
}
.sec-badge.net-pending {
    top: auto;
    bottom: 10px;
    right: 10px;
    border-color: var(--amber);
    color: var(--amber);
    background: rgba(20, 14, 2, 0.92);
}
.sandbox-pill.net-on {
    border-color: var(--cyan);
    color: var(--cyan);
    background: rgba(0, 240, 255, 0.12);
}
.net-access-box {
    padding: 0.9rem 1.05rem;
    border-radius: 16px;
    border: 1px solid rgba(0, 240, 255, 0.34);
    background: rgba(0, 18, 28, 0.65);
}
.net-access-box.admin-mode {
    border-color: rgba(57, 255, 20, 0.45);
    background: rgba(4, 22, 10, 0.65);
}
.net-toggle-label {
    display: flex !important;
    align-items: center;
    gap: 0.6rem;
    cursor: pointer;
    color: #eef6ff !important;
    font-family: 'Rajdhani', sans-serif !important;
    font-size: 1rem !important;
    font-weight: 700;
    margin-bottom: 0.35rem !important;
}
.net-toggle-label input[type="checkbox"] {
    width: 18px;
    height: 18px;
    accent-color: #00f0ff;
    cursor: pointer;
    flex-shrink: 0;
}
.net-access-box.admin-mode .net-toggle-label input[type="checkbox"] {
    accent-color: #39ff14;
}
.net-access-hint {
    color: #9fb2d4;
    font-size: 0.85rem;
    line-height: 1.42;
}
#net-reason-wrap { margin-top: 0.6rem; }
#net-reason-wrap[hidden] { display: none !important; }
"""

for root in FE_ROOTS:
    css_path = os.path.join(root, "css", "argan-artifacts.css")
    if os.path.isfile(css_path):
        css = open(css_path, "r", encoding="utf-8").read()
        if ".net-access-box" not in css:
            open(css_path, "w", encoding="utf-8").write(css + CSS_ADD)
            print("  Patched", css_path)
        else:
            print("  CSS already patched:", css_path)

JS_REPS = [
    ("const MAX_BYTES = 4 * 1024 * 1024;", "const MAX_BYTES = 12 * 1024 * 1024;"),
    (
        "{ id: 'obfuscated_exec', msg: 'Podezřelé obfuskované spouštění kódu (eval/Function + atob)', re: /(?:\\beval\\s*\\(\\s*atob\\b|\\bnew\\s+Function\\s*\\(|\\batob\\s*\\([^)]{120,})/i },",
        "{ id: 'obfuscated_exec', msg: 'Podezřelé obfuskované spouštění kódu (eval + atob)', re: /(?:\\beval\\s*\\(\\s*atob\\b|\\batob\\s*\\([^)]{120,})/i },",
    ),
    (
        "{ id: 'doc_write', msg: 'Použití document.write()', re: /\\bdocument\\s*\\.\\s*write(?:ln)?\\s*\\(/i }",
        "{ id: 'new_function', msg: 'Použití new Function() (často ve Three.js / shaderech – ke kontrole)', re: /\\bnew\\s+Function\\s*\\(/i },\n        { id: 'network_cdn_three', msg: 'Detekován Three.js / importmap z externího CDN – vyžaduje povolený síťový přístup (admin nebo žádost hráče)', re: /(?:unpkg\\.com|cdn\\.jsdelivr\\.net|cdnjs\\.cloudflare\\.com|esm\\.sh|three(?:\\.module)?(?:\\.min)?\\.js)/i },\n        { id: 'doc_write', msg: 'Použití document.write()', re: /\\bdocument\\s*\\.\\s*write(?:ln)?\\s*\\(/i }",
    ),
    (
        "function refreshPublishAdminUi() {\n        if (editingItem) return;",
        """function refreshPublishAdminUi() {
        const netBox = document.getElementById('net-access-box');
        const netTxt = document.getElementById('net-toggle-text');
        const reasonWrap = document.getElementById('net-reason-wrap');
        const netChk = document.getElementById('up-allow-network');
        if (netBox && netTxt) {
            netBox.classList.toggle('admin-mode', isAdminUser);
            if (isAdminUser) {
                netTxt.textContent = '⚡ Povolit síťový přístup přímo (ADMIN – Three.js CDN, fetch, WebSocket, externí textury/API)';
                if (reasonWrap) reasonWrap.hidden = true;
            } else {
                netTxt.textContent = '🙋 Požádat admina o síťový přístup (Three.js CDN, fetch, WebSocket, externí textury/API)';
                if (reasonWrap) reasonWrap.hidden = !(netChk && netChk.checked);
            }
        }
        if (editingItem) return;""",
    ),
    (
        "if (gEl) gEl.value = (item.tags || []).join(', ');\n        closeViewer();",
        """if (gEl) gEl.value = (item.tags || []).join(', ');
        const netChk = document.getElementById('up-allow-network');
        const netReason = document.getElementById('up-network-reason');
        if (netChk) netChk.checked = Boolean(item.allow_network || item.network_request_status === 'pending');
        if (netReason) netReason.value = item.network_request_reason || '';
        refreshPublishAdminUi();
        closeViewer();""",
    ),
    (
        """                    <span class="src-badge ${isArgan ? '' : 'community'}">${srcLabel}</span>
                    ${secBadge}""",
        """                    <span class="src-badge ${isArgan ? '' : 'community'}">${srcLabel}</span>
                    ${secBadge}
                    ${item.allow_network ? '<span class="sec-badge net" title="Povolen síťový přístup (bez allow-same-origin)">🌐 NET OK</span>' : (item.network_request_status === 'pending' ? '<span class="sec-badge net-pending" title="Čeká na schválení síťového přístupu adminem">⏳ NET ČEKÁ</span>' : '')}""",
    ),
    (
        "const ALLOWED_EXTS = ['.html', '.htm', '.css', '.js'];",
        """const TEXT_EXTS = ['.html', '.htm', '.css', '.js', '.mjs', '.cjs', '.json', '.glsl', '.vert', '.frag', '.vs', '.fs', '.obj', '.mtl', '.gltf', '.svg'];
    const BINARY_EXTS = ['.glb', '.bin', '.hdr', '.png', '.jpg', '.jpeg', '.webp', '.gif', '.woff2', '.ttf'];
    const ALLOWED_EXTS = [...TEXT_EXTS, ...BINARY_EXTS];
    const SCRIPT_EXTS = ['.js', '.mjs', '.cjs'];
    const MIME_MAP = {'.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp','.gif':'image/gif','.glb':'model/gltf-binary','.gltf':'model/gltf+json','.bin':'application/octet-stream','.json':'application/json','.hdr':'application/octet-stream','.woff2':'font/woff2','.ttf':'font/ttf','.obj':'text/plain','.mtl':'text/plain','.glsl':'text/plain','.vert':'text/plain','.frag':'text/plain','.vs':'text/plain','.fs':'text/plain'};""",
    ),
    (
        "if (entry.ext === '.js') {\n            return scanTextWithRules(entry.text, BLOCK_RULES, WARN_RULES, entry.relPath);\n        }",
        "if (BINARY_EXTS.includes(entry.ext) || ['.json', '.glsl', '.vert', '.frag', '.vs', '.fs', '.obj', '.mtl', '.gltf'].includes(entry.ext)) return { status: 'pass', findings: [] };\n        if (SCRIPT_EXTS.includes(entry.ext)) {\n            return scanTextWithRules(entry.text, BLOCK_RULES, WARN_RULES, entry.relPath);\n        }",
    ),
    (
        "const editBtn = document.getElementById('viewer-edit-btn');\n        if (editBtn) editBtn.style.display = isOwner(item) ? 'inline-flex' : 'none';",
        """if (sandboxPill && !item._local_only) {
            sandboxPill.classList.toggle('net-on', Boolean(item.allow_network));
            sandboxPill.textContent = item.allow_network
                ? '🌐 SANDBOX: allow-scripts + SÍŤ (bez allow-same-origin)'
                : (item.source === 'argan' ? '🔒 SANDBOX: allow-scripts · ARGAN' : '🔒 SANDBOX: allow-scripts · OFFLINE (bez allow-same-origin)');
        }
        const editBtn = document.getElementById('viewer-edit-btn');
        if (editBtn) editBtn.style.display = isOwner(item) ? 'inline-flex' : 'none';
        const netBtn = document.getElementById('viewer-net-btn');
        if (netBtn) {
            netBtn.style.display = (!item._local_only && isOwner(item) && !item.allow_network) ? 'inline-flex' : 'none';
            netBtn.textContent = isAdminUser ? '⚡ Povolit síť' : (item.network_request_status === 'pending' ? '⏳ Žádost o síť odeslána' : '🌐 Požádat o síť');
        }""",
    ),
    (
        "if (selectedFile) fd.append('file', selectedFile);",
        """const _nc = document.getElementById('up-allow-network');
                const _nr = (document.getElementById('up-network-reason')?.value || '').trim();
                if (isAdminUser) fd.append('allow_network', _nc && _nc.checked ? '1' : '0');
                else if (_nc && _nc.checked) { fd.append('request_network', '1'); if (_nr) fd.append('network_reason', _nr); }
                if (selectedFile) fd.append('file', selectedFile);""",
    ),
    (
        "fd.append('file', selectedFile);\n\n                const res = await fetch('/api/artifacts/upload'",
        """const _nc2 = document.getElementById('up-allow-network');
                const _nr2 = (document.getElementById('up-network-reason')?.value || '').trim();
                if (isAdminUser && _nc2 && _nc2.checked) fd.append('allow_network', '1');
                else if (!isAdminUser && _nc2 && _nc2.checked) { fd.append('request_network', '1'); if (_nr2) fd.append('network_reason', _nr2); }
                fd.append('file', selectedFile);

                const res = await fetch('/api/artifacts/upload'""",
    ),
    (
        "document.getElementById('viewer-dl-btn')?.addEventListener('click', () => downloadArtifact(activeViewerItem));",
        """document.getElementById('up-allow-network')?.addEventListener('change', () => {
            const rw = document.getElementById('net-reason-wrap');
            const ck = document.getElementById('up-allow-network');
            if (rw && !isAdminUser) rw.hidden = !(ck && ck.checked);
        });
        document.getElementById('viewer-net-btn')?.addEventListener('click', async () => {
            if (!activeViewerItem || activeViewerItem._local_only) return;
            const slug = activeViewerItem.slug;
            try {
                if (isAdminUser) {
                    const r = await fetch(`/api/admin/artifacts/${encodeURIComponent(slug)}/network`, {
                        method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin',
                        body: JSON.stringify({ allow_network: true, status: 'approved' })
                    });
                    const d = await r.json().catch(() => ({}));
                    if (!r.ok) return alert(d.error || 'Chyba povolení sítě.');
                    activeViewerItem.allow_network = true; activeViewerItem.network_request_status = 'approved';
                    allItems = allItems.map(x => x.slug === slug ? Object.assign({}, x, { allow_network: true, network_request_status: 'approved' }) : x);
                    renderCards(); openViewer(activeViewerItem, false); return;
                }
                const reason = prompt('Proč potřebuje tento artefakt síťový přístup? (např. Three.js CDN, API, externí textury)', activeViewerItem.network_request_reason || '');
                if (reason === null) return;
                const r = await fetch(`/api/artifacts/${encodeURIComponent(slug)}/request-network`, {
                    method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin',
                    body: JSON.stringify({ reason: reason.trim() })
                });
                const d = await r.json().catch(() => ({}));
                if (!r.ok) return alert(d.error || 'Chyba odeslání žádosti.');
                activeViewerItem.network_request_status = 'pending'; activeViewerItem.network_request_reason = reason.trim();
                allItems = allItems.map(x => x.slug === slug ? Object.assign({}, x, { network_request_status: 'pending', network_request_reason: reason.trim() }) : x);
                renderCards(); openViewer(activeViewerItem, false);
                alert('✅ Žádost o síťový přístup byla odeslána administrátorovi.');
            } catch (err) { alert('Chyba spojení: ' + (err.message || err)); }
        });
        document.getElementById('viewer-dl-btn')?.addEventListener('click', () => downloadArtifact(activeViewerItem));""",
    ),
    ("max. 4 MB", "max. 12 MB"),
    ("limit 4 MB", "limit 12 MB"),
]

ADMIN_BYPASS_REPS = [
    (
        """        } else {
            box.className = 'audit-box blocked';
            box.innerHTML = `<b>🛑 Nahrání ZABLOKOVÁNO (${scan.findings.length} kritických nálezů)</b><br>` +
                scan.findings.map(f => `• [${f.severity.toUpperCase()}] Řádek ${f.line}: ${escapeHtml(f.message)}`).join('<br>');
            if (submitBtn) submitBtn.disabled = true;
        }""",
        """        } else if (isAdminUser) {
            box.className = 'audit-box warn';
            box.innerHTML = `<b>⚡ ADMIN BYPASS: Bezpečnostní kontrola našla ${scan.findings.length} nálezů</b><br>` +
                scan.findings.map(f => `• [${f.severity.toUpperCase()}] Řádek ${f.line}: ${escapeHtml(f.message)}`).join('<br>') +
                `<br><span style="color:#39ff14;font-weight:700;">Jako administrátor můžeš artefakt publikovat i s těmito varováními/nálezy.</span>`;
            if (submitBtn) submitBtn.disabled = false;
        } else {
            box.className = 'audit-box blocked';
            box.innerHTML = `<b>🛑 Nahrání ZABLOKOVÁNO (${scan.findings.length} kritických nálezů)</b><br>` +
                scan.findings.map(f => `• [${f.severity.toUpperCase()}] Řádek ${f.line}: ${escapeHtml(f.message)}`).join('<br>');
            if (submitBtn) submitBtn.disabled = true;
        }""",
    ),
    (
        "if (selectedScan && selectedScan.status === 'blocked') {",
        "if (!isAdminUser && selectedScan && selectedScan.status === 'blocked') {",
    ),
]

for root in FE_ROOTS:
    js_path = os.path.join(root, "js", "argan-artifacts.js")
    if os.path.isfile(js_path):
        js = open(js_path, "r", encoding="utf-8").read()
        changed = False
        if "up-allow-network" not in js:
            for old, new in JS_REPS:
                if old in js:
                    js = js.replace(old, new)
                    changed = True
        if "ADMIN BYPASS: Bezpečnostní kontrola" not in js:
            for old, new in ADMIN_BYPASS_REPS:
                if old in js:
                    js = js.replace(old, new)
                    changed = True
        if changed:
            open(js_path, "w", encoding="utf-8").write(js)
            print("  Patched", js_path)
        else:
            print("  JS already patched:", js_path)
PYFE

echo "=== Live check ==="
for adm in /projekty/argan/frontend/dev/admin.html /projekty/argan/frontend/beta/admin.html /projekty/argan/frontend/stable/admin.html /projekty/argan/frontend/admin.html; do
  if [[ -f "$adm" ]] && ! grep -q "argan-artifacts-nav.js" "$adm"; then
    python3 - "$adm" << 'PYADM'
import sys
p = sys.argv[1]
s = open(p, "r", encoding="utf-8").read()
if "argan-artifacts-nav.js" not in s and "</body>" in s:
    s = s.replace("</body>", '    <script src="js/argan-artifacts-nav.js?v=20261226t3n1"></script>\n</body>', 1)
    open(p, "w", encoding="utf-8").write(s)
    print(f"  Added argan-artifacts-nav.js to {p}")
PYADM
  fi
done
for u in "https://argan.fun/api/artifacts"; do
  code="$(curl -s -o /dev/null -w '%{http_code}' --max-time 6 "$u" 2>/dev/null || echo ERR)"
  echo "  $u -> HTTP $code"
done
echo "DONE! (Backup kept at $BACKUP)"
if [[ -f "$SELF_PATH" ]] && [[ "${KEEP_SELF:-0}" != "1" ]]; then
  rm -f -- "$SELF_PATH" && echo "Self-deleted: $SELF_PATH"
fi
