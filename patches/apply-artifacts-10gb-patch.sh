#!/usr/bin/env bash
set -euo pipefail

# Self-deleting, idempotent patch for argan.fun:
#   - Increases artifact upload limit to 10 GB (chunked 4 MB streaming, Cloudflare/Nginx safe!)
#   - Supports true multi-file folder bundles (assets/ferrari.glb, js/libs/draco/gltf/*.wasm, etc.)
#     served at /api/artifacts/<slug>/files/<path:subpath> with proper MIME types
#   - Admin uploads go directly into source='argan' (Argan Made) & bypass static security blocks
#   - Supports allow_network (admin direct) & request_network (player -> pending admin approval)
#   - Never modifies /etc/nginx or existing users/scores in argan.db
#   - Updates dev, beta & stable js/argan-artifacts.js to stream 4 MB chunks with live progress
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

# 1) Bump ARTIFACTS_MAX_BYTES to 10 GB
src = re.sub(
    r"ARTIFACTS_MAX_BYTES\s*=\s*[^\n]+",
    "ARTIFACTS_MAX_BYTES = 10 * 1024 * 1024 * 1024  # 10 GB (chunked streaming)",
    src,
    count=1,
)

# 2) Add chunked multi-file bundle endpoints (idempotent)
marker = "ARGAN_PATCH_ARTIFACTS_10GB_START"
if marker not in src:
    block = '''
# === ARGAN_PATCH_ARTIFACTS_10GB_START ===
import mimetypes as _art_mimetypes
_art_mimetypes.add_type("application/wasm", ".wasm")
_art_mimetypes.add_type("model/gltf-binary", ".glb")
_art_mimetypes.add_type("model/gltf+json", ".gltf")
_art_mimetypes.add_type("text/javascript", ".mjs")

ARTIFACTS_BUNDLES_DIR = os.path.join(ARTIFACTS_STORAGE_DIR, "bundles")
ARTIFACTS_STAGING_DIR = os.path.join(ARTIFACTS_STORAGE_DIR, "tmp_chunks")
ARTIFACTS_BUNDLE_MAX_BYTES = 10 * 1024 * 1024 * 1024  # 10 GB
os.makedirs(ARTIFACTS_BUNDLES_DIR, exist_ok=True)
os.makedirs(ARTIFACTS_STAGING_DIR, exist_ok=True)


def _safe_bundle_rel_path(rel_path: str) -> str:
    p = str(rel_path or "").replace("\\\\", "/").lstrip("/")
    parts = [seg for seg in p.split("/") if seg and seg not in (".", "..")]
    clean = "/".join(parts)
    if not clean or ".." in parts:
        return ""
    return clean


def _dir_size_bytes(path: str) -> int:
    total = 0
    for r, _dirs, files in os.walk(path):
        for fn in files:
            try:
                total += os.path.getsize(os.path.join(r, fn))
            except OSError:
                pass
    return total


@app.route("/api/artifacts/upload-chunk", methods=["POST"])
def api_artifacts_upload_chunk():
    upload_id = re.sub(r"[^a-zA-Z0-9_-]", "", str(request.form.get("upload_id") or ""))[:64]
    if len(upload_id) < 8:
        return jsonify({"ok": False, "error": "Neplatné upload_id."}), 400
    rel_path = _safe_bundle_rel_path(request.form.get("rel_path") or "")
    if not rel_path:
        return jsonify({"ok": False, "error": "Neplatná relativní cesta souboru."}), 400
    try:
        chunk_index = int(request.form.get("chunk_index") or 0)
        total_chunks = max(1, int(request.form.get("total_chunks") or 1))
    except ValueError:
        return jsonify({"ok": False, "error": "Neplatný index chunku."}), 400
    chunk = request.files.get("chunk")
    if chunk is None:
        return jsonify({"ok": False, "error": "Chybí chunk soubor."}), 400

    stage_root = os.path.realpath(os.path.join(ARTIFACTS_STAGING_DIR, upload_id))
    if not stage_root.startswith(os.path.realpath(ARTIFACTS_STAGING_DIR) + os.sep):
        return jsonify({"ok": False, "error": "Neplatný staging adresář."}), 400
    dest = os.path.realpath(os.path.join(stage_root, rel_path))
    if not dest.startswith(stage_root + os.sep):
        return jsonify({"ok": False, "error": "Cesta mimo staging adresář."}), 400
    os.makedirs(os.path.dirname(dest), exist_ok=True)

    mode = "wb" if chunk_index == 0 else "ab"
    with open(dest, mode) as out_f:
        shutil.copyfileobj(chunk.stream, out_f, length=1024 * 1024)

    return jsonify({"ok": True, "rel_path": rel_path, "chunk_index": chunk_index, "total_chunks": total_chunks}), 200


@app.route("/api/artifacts/upload-finalize", methods=["POST"])
def api_artifacts_upload_finalize():
    data = request.get_json(force=True, silent=True) or {}
    upload_id = re.sub(r"[^a-zA-Z0-9_-]", "", str(data.get("upload_id") or ""))[:64]
    title = str(data.get("title") or "").strip()[:120]
    description = str(data.get("description") or "").strip()[:1000]
    author = str(data.get("author") or "").strip()[:60] or "Anonym"
    tags_raw = data.get("tags") or ""
    if isinstance(tags_raw, list):
        tags = [re.sub(r"\\s+", " ", str(t).strip())[:24] for t in tags_raw if str(t).strip()][:8]
    else:
        tags = [re.sub(r"\\s+", " ", t.strip())[:24] for t in str(tags_raw).split(",") if t.strip()][:8]

    if len(upload_id) < 8:
        return jsonify({"ok": False, "error": "Neplatné upload_id."}), 400
    if len(title) < 3:
        return jsonify({"ok": False, "error": "Název musí mít alespoň 3 znaky."}), 400
    if len(description) < 10:
        return jsonify({"ok": False, "error": "Popis musí mít alespoň 10 znaků."}), 400

    stage_root = os.path.realpath(os.path.join(ARTIFACTS_STAGING_DIR, upload_id))
    if not stage_root.startswith(os.path.realpath(ARTIFACTS_STAGING_DIR) + os.sep) or not os.path.isdir(stage_root):
        return jsonify({"ok": False, "error": "Nahrané soubory nenalezeny (staging prázdný)."}), 400

    total_bytes = _dir_size_bytes(stage_root)
    if total_bytes <= 0:
        shutil.rmtree(stage_root, ignore_errors=True)
        return jsonify({"ok": False, "error": "Balíček je prázdný."}), 400
    if total_bytes > ARTIFACTS_BUNDLE_MAX_BYTES:
        shutil.rmtree(stage_root, ignore_errors=True)
        return jsonify({"ok": False, "error": "Balíček přesahuje limit 10 GB."}), 400

    entry_path = _safe_bundle_rel_path(data.get("entry_path") or "index.html")
    if not entry_path or not os.path.isfile(os.path.join(stage_root, entry_path)):
        found = ""
        for r, _dirs, files in os.walk(stage_root):
            for fn in sorted(files):
                if fn.lower() in ("index.html", "index.htm"):
                    found = os.path.relpath(os.path.join(r, fn), stage_root).replace("\\\\", "/")
                    break
            if found:
                break
        if not found:
            for r, _dirs, files in os.walk(stage_root):
                for fn in sorted(files):
                    if fn.lower().endswith((".html", ".htm")):
                        found = os.path.relpath(os.path.join(r, fn), stage_root).replace("\\\\", "/")
                        break
                if found:
                    break
        entry_path = found or "index.html"

    sess_user = get_session_user()
    is_admin = bool(sess_user and (sess_user.get("is_admin") or str(sess_user.get("role") or "").lower() == "admin"))
    sec_status = "pass"
    findings = []
    entry_full = os.path.join(stage_root, entry_path)
    if os.path.isfile(entry_full) and os.path.getsize(entry_full) <= 4 * 1024 * 1024:
        try:
            html_txt = open(entry_full, "r", encoding="utf-8", errors="replace").read()
            sec_status, findings = _scan_artifact_html(html_txt)
        except Exception:
            pass
    if sec_status == "blocked" and not is_admin:
        shutil.rmtree(stage_root, ignore_errors=True)
        return jsonify({
            "ok": False,
            "error": "Upload zablokován bezpečnostní kontrolou.",
            "security_status": sec_status,
            "security_findings": findings,
        }), 400

    slug = _slugify_artifact(title)
    bundle_dest = os.path.realpath(os.path.join(ARTIFACTS_BUNDLES_DIR, slug))
    if not bundle_dest.startswith(os.path.realpath(ARTIFACTS_BUNDLES_DIR) + os.sep):
        shutil.rmtree(stage_root, ignore_errors=True)
        return jsonify({"ok": False, "error": "Neplatná cílová cesta."}), 400
    if os.path.exists(bundle_dest):
        shutil.rmtree(bundle_dest, ignore_errors=True)
    shutil.move(stage_root, bundle_dest)

    source = "argan" if is_admin else "community"
    entry_url = f"/api/artifacts/{slug}/files/{entry_path}"
    now_iso = datetime.utcnow().strftime("%Y-%m-%dT%H:%M:%SZ")
    req_allow_net = bool(data.get("allow_network"))
    req_net = bool(data.get("request_network"))
    net_reason = re.sub(r"\\s+", " ", str(data.get("network_reason") or "").strip())[:300]
    allow_net_val = 1 if (is_admin and req_allow_net) else 0
    net_status_val = "approved" if allow_net_val else ("pending" if req_net else "none")
    net_by = (sess_user.get("username") or "admin") if allow_net_val and sess_user else ""
    net_at = now_iso if allow_net_val else ""

    if "_ensure_artifact_threejs_net_cols" in globals():
        _ensure_artifact_threejs_net_cols()

    with sqlite3.connect(DB_PATH) as conn:
        conn.row_factory = sqlite3.Row
        conn.execute("""
            INSERT INTO artifacts
            (slug, title, description, author, source, tags_json, status, featured,
             file_path, entry_url, thumb_url, file_size, sha256, security_status,
             security_findings_json, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, 'approved', 0, ?, ?, '', ?, '', ?, ?, ?, ?)
        """, (
            slug, title, description, author, source, json.dumps(tags, ensure_ascii=False),
            f"bundles/{slug}/{entry_path}", entry_url, total_bytes, sec_status,
            json.dumps(findings, ensure_ascii=False), now_iso, now_iso
        ))
        cols = [r[1] for r in conn.execute("PRAGMA table_info(artifacts)").fetchall()]
        if "allow_network" in cols:
            conn.execute("""
                UPDATE artifacts SET
                    allow_network = ?, network_request_status = ?, network_request_reason = ?,
                    network_approved_by = ?, network_approved_at = ?
                WHERE slug = ?
            """, (allow_net_val, net_status_val, net_reason, net_by, net_at, slug))
        if "owner_id" in cols and sess_user:
            conn.execute("UPDATE artifacts SET owner_id = ? WHERE slug = ?", (sess_user["id"], slug))
        conn.commit()
        row = conn.execute("SELECT * FROM artifacts WHERE slug = ?", (slug,)).fetchone()

    item = _artifact_row_to_dict(row)
    _dump_artifacts_metadata_json()
    try:
        _notify_admin_new_artifact(item)
    except Exception:
        pass
    return jsonify({"ok": True, "item": item}), 201


@app.route("/api/artifacts/<slug>/files/<path:subpath>", methods=["GET"])
def api_artifacts_bundle_file(slug, subpath):
    clean_slug = re.sub(r"[^a-z0-9-]+", "", str(slug or "").lower())[:64]
    rel = _safe_bundle_rel_path(subpath)
    if not clean_slug or not rel:
        return jsonify({"error": "Neplatná cesta."}), 400
    with sqlite3.connect(DB_PATH) as conn:
        conn.row_factory = sqlite3.Row
        row = conn.execute("SELECT * FROM artifacts WHERE slug = ?", (clean_slug,)).fetchone()
    if not row:
        return jsonify({"error": "Artefakt nenalezen."}), 404
    if row["status"] != "approved":
        sess_user = get_session_user()
        if not sess_user or not sess_user.get("is_admin"):
            return jsonify({"error": "Artefakt není veřejně dostupný."}), 403
    bundle_root = os.path.realpath(os.path.join(ARTIFACTS_BUNDLES_DIR, clean_slug))
    fp = os.path.realpath(os.path.join(bundle_root, rel))
    if not fp.startswith(bundle_root + os.sep) or not os.path.isfile(fp):
        return jsonify({"error": "Soubor v balíčku nenalezen."}), 404

    mime, _ = _art_mimetypes.guess_type(fp)
    if fp.lower().endswith(".wasm"):
        mime = "application/wasm"
    elif fp.lower().endswith(".glb"):
        mime = "model/gltf-binary"
    elif fp.lower().endswith(".mjs"):
        mime = "text/javascript"
    resp = make_response(send_file(fp, mimetype=mime or "application/octet-stream", conditional=True))
    resp.headers["X-Content-Type-Options"] = "nosniff"
    resp.headers["Referrer-Policy"] = "no-referrer"
    if fp.lower().endswith((".html", ".htm")):
        _allow_net = bool(row["allow_network"]) if "allow_network" in row.keys() else False
        if _allow_net:
            resp.headers["Content-Security-Policy"] = (
                "sandbox allow-scripts; default-src 'none'; "
                "script-src 'self' 'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval' https: data: blob:; "
                "style-src 'self' 'unsafe-inline' https: data:; "
                "font-src 'self' https: data:; img-src 'self' data: blob: https:; "
                "media-src 'self' data: blob: https:; connect-src 'self' https: wss: data: blob:; "
                "worker-src 'self' blob:; form-action 'none'; base-uri 'none';"
            )
        else:
            resp.headers["Content-Security-Policy"] = (
                "sandbox allow-scripts; default-src 'none'; "
                "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' data: blob:; "
                "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; "
                "font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data: blob: https:; "
                "media-src 'self' data: blob:; connect-src 'self' data: blob:; "
                "worker-src 'self' blob:; form-action 'none'; base-uri 'none';"
            )
    return resp
# === ARGAN_PATCH_ARTIFACTS_10GB_END ===
'''
    m = re.search(r'^if\s+__name__\s*==\s*["\x27]__main__["\x27]\s*:', src, re.M)
    src = (src[:m.start()] + "\n" + block + "\n" + src[m.start():]) if m else (src.rstrip() + "\n" + block + "\n")
    print("[2/4] Added 10 GB chunked multi-file upload endpoints.")
else:
    print("[2/4] 10 GB chunked patch already present.")

if len(src) != orig_len:
    open(app_path, "w", encoding="utf-8").write(src)
    print(f"[2/4] Updated {app_path} (+{len(src)-orig_len} bytes).")
PYEOF

echo "[3/4] Checking Python syntax..."
python3 -m py_compile "$APP_PY" || { cp -a "$BACKUP" "$APP_PY"; exit 1; }

echo "[4/4] Reloading Gunicorn..."
for piddir in /proc/[0-9]*; do
  pid="${piddir##*/}"
  [[ -r "$piddir/cmdline" ]] || continue
  cmd="$(tr '\0' ' ' < "$piddir/cmdline" 2>/dev/null || true)"
  if [[ "$cmd" == *gunicorn* ]] && [[ "$cmd" == *app* ]]; then
    ppid="$(awk '/^PPid:/{print $2}' "$piddir/status" 2>/dev/null || echo 0)"
    pcmd=""
    [[ -r "/proc/$ppid/cmdline" ]] && pcmd="$(tr '\0' ' ' < "/proc/$ppid/cmdline" 2>/dev/null || true)"
    if [[ "$pcmd" != *gunicorn* ]]; then
      echo "  Reloading Gunicorn master PID $pid"
      kill -HUP "$pid" || true
    fi
  fi
done

echo "[4b/4] Updating DEV, BETA & STABLE js/argan-artifacts.js for 10 GB chunked multi-file upload..."
python3 - << 'PYFE'
import os, re

FE_ROOTS = [
    "/projekty/argan/frontend/dev",
    "/projekty/argan/frontend/beta",
    "/projekty/argan/frontend/stable",
    "/projekty/argan/frontend",
]

CHUNK_UPLOAD_FN = """
    const CHUNK_SIZE_BYTES = 4 * 1024 * 1024; // 4 MB chunks (safe for Cloudflare 100 MB & Nginx limits)
    async function uploadBundleChunked(params, setMsg) {
        const uploadId = 'up_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 10);
        const files = bundleEntries.filter(e => e && e.file && e.relPath);
        const totalBytes = files.reduce((s, e) => s + (e.file.size || 0), 0);
        let sentBytes = 0;
        for (const entry of files) {
            const file = entry.file;
            const totalChunks = Math.max(1, Math.ceil(file.size / CHUNK_SIZE_BYTES));
            for (let ci = 0; ci < totalChunks; ci++) {
                const start = ci * CHUNK_SIZE_BYTES;
                const end = Math.min(file.size, start + CHUNK_SIZE_BYTES);
                const slice = file.slice(start, end);
                const fd = new FormData();
                fd.append('upload_id', uploadId);
                fd.append('rel_path', entry.relPath);
                fd.append('chunk_index', String(ci));
                fd.append('total_chunks', String(totalChunks));
                fd.append('chunk', slice, file.name);
                const pct = totalBytes > 0 ? Math.min(99, Math.round((sentBytes / totalBytes) * 100)) : 0;
                setMsg(`⏳ Nahrávám ${pct}% (${formatBytes(sentBytes)} / ${formatBytes(totalBytes)}) — ${entry.relPath}`, '#00f0ff');
                const r = await fetch('/api/artifacts/upload-chunk', { method: 'POST', credentials: 'same-origin', body: fd });
                if (!r.ok) {
                    const errD = await r.json().catch(() => ({}));
                    throw new Error(errD.error || `Chunk selhal (HTTP ${r.status}) u souboru ${entry.relPath}`);
                }
                sentBytes += (end - start);
            }
        }
        setMsg('⏳ Dokončuji a registruji artefakt na serveru...', '#00f0ff');
        const fin = await fetch('/api/artifacts/upload-finalize', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'same-origin',
            body: JSON.stringify({
                upload_id: uploadId,
                title: params.title,
                description: params.desc,
                author: params.author,
                tags: params.tags,
                entry_path: bundleEntryPath || 'index.html',
                allow_network: Boolean(params.allowNetwork),
                request_network: Boolean(params.requestNetwork),
                network_reason: params.networkReason || ''
            })
        });
        const data = await fin.json().catch(() => ({}));
        if (!fin.ok || !data.ok || !data.item) {
            const err = new Error(data.error || `Finalizace selhala (HTTP ${fin.status}).`);
            err.security_findings = data.security_findings;
            throw err;
        }
        return data.item;
    }
"""

for root in FE_ROOTS:
    js_path = os.path.join(root, "js", "argan-artifacts.js")
    if not os.path.isfile(js_path):
        continue
    js = open(js_path, "r", encoding="utf-8").read()
    orig = js

    # 1. Bump MAX_BYTES to 10 GB
    js = re.sub(r"const MAX_BYTES\s*=\s*[^;]+;", "const MAX_BYTES = 10 * 1024 * 1024 * 1024;", js, count=1)
    js = js.replace("max. 12 MB", "max. 10 GB").replace("limit 12 MB", "limit 10 GB")
    js = js.replace("max. 4 MB", "max. 10 GB").replace("limit 4 MB", "limit 10 GB")

    # 2. Ensure .wasm is allowed in TEXT/BINARY extensions
    if "'.wasm'" not in js and "BINARY_EXTS = [" in js:
        js = js.replace("BINARY_EXTS = [", "BINARY_EXTS = ['.wasm', ", 1)

    # 3. Skip single-file Blob merging when bundle has binary files or > 2 MB (stream raw files instead!)
    old_bundle_size_guard = "const bundledBytes = new Blob([built.html], { type: 'text/html;charset=utf-8' });"
    new_bundle_size_guard = """const _hasBinOrBig = bundleEntries.some(e => (typeof BINARY_EXTS !== 'undefined' && BINARY_EXTS.includes(e.ext)) || (e.size || 0) > 2 * 1024 * 1024);
        if (_hasBinOrBig) {
            const _tot = bundleEntries.reduce((s, e) => s + (e.size || 0), 0);
            selectedHtmlText = '<!-- chunked-multifile-bundle -->';
            selectedFile = new File(['chunked'], (bundleFolderName || 'bundle') + '.bundle', { type: 'application/octet-stream' });
            selectedScan = { status: overallStatus, findings: combinedFindings };
            if (lbl) lbl.textContent = `📦 Multi-file balíček (chunked upload až 10 GB): ${bundleEntries.length} souborů (${formatBytes(_tot)})`;
            const titleInput = document.getElementById('up-title');
            if (titleInput && !titleInput.value.trim() && !editingItem) {
                const guess = bundleFolderName || bundleEntries[0].relPath.replace(/\\.[^.]+$/, '');
                if (guess && guess.length >= 3) titleInput.value = guess.slice(0, 120);
            }
            renderBundleMapBox(built);
            renderAuditBox(selectedScan, '');
            return;
        }
        const bundledBytes = new Blob([built.html], { type: 'text/html;charset=utf-8' });"""
    if "_hasBinOrBig" not in js and old_bundle_size_guard in js:
        js = js.replace(old_bundle_size_guard, new_bundle_size_guard, 1)

    # 4. Inject uploadBundleChunked helper & call it on upload (no silent LOCAL ONLY fallback!)
    if "uploadBundleChunked" not in js:
        anchor = "    async function submitUpload(e) {"
        if anchor in js:
            js = js.replace(anchor, CHUNK_UPLOAD_FN + "\n" + anchor, 1)
        old_live = "        if (apiMode === 'live') {\n            try {"
        new_live = """        if (apiMode === 'live') {
            try {
                if (bundleEntries.length > 0) {
                    const _nc = document.getElementById('up-allow-network');
                    const _nr = (document.getElementById('up-network-reason')?.value || '').trim();
                    const uploadedItem = await uploadBundleChunked({
                        title, desc, author, tags,
                        allowNetwork: isAdminUser && _nc && _nc.checked,
                        requestNetwork: !isAdminUser && _nc && _nc.checked,
                        networkReason: _nr
                    }, setMsg);
                    allItems = allItems.filter(x => x.slug !== uploadedItem.slug);
                    allItems.push(uploadedItem);
                    ownedSlugs.add(uploadedItem.slug);
                    allItems = ensureSzFirst(allItems, false);
                    refreshUI();
                    const isArg = uploadedItem.source === 'argan';
                    setTab(isArg ? 'argan' : 'user', true);
                    setMsg(isArg ? '⚡ Multi-file artefakt publikován jako ADMIN do Argan Made!' : '✅ Multi-file artefakt publikován do User Made!', '#39ff14');
                    resetUploadForm();
                    refreshPublishAdminUi();
                    return;
                }"""
        if old_live in js:
            js = js.replace(old_live, new_live, 1)

        # Show real error instead of silently falling back to IndexedDB
        old_catch = """            } catch (_) {}
        }"""
        new_catch = """            } catch (err) {
                if (err && err.security_findings) {
                    renderAuditBox({ status: 'blocked', findings: err.security_findings }, '');
                }
                setMsg('❌ Chyba nahrání na server: ' + (err && err.message ? err.message : err), '#ff007f');
                if (submitBtn) submitBtn.disabled = false;
                return;
            }
        }"""
        if old_catch in js:
            js = js.replace(old_catch, new_catch, 1)

    if js != orig:
        open(js_path, "w", encoding="utf-8").write(js)
        print("  Patched", js_path)
    else:
        print("  OK (already patched):", js_path)

    # Bump cache-bust in artifacts.html
    html_path = os.path.join(root, "artifacts.html")
    if os.path.isfile(html_path):
        ht = open(html_path, "r", encoding="utf-8").read()
        ht2 = re.sub(r"argan-artifacts\.js\?v=[^\"']+", "argan-artifacts.js?v=20261226t10g1", ht)
        ht2 = ht2.replace("max. 12 MB", "max. 10 GB")
        if ".wasm" not in ht2:
            ht2 = ht2.replace(".glb,.gltf,.bin,", ".glb,.gltf,.bin,.wasm,")
        if ht2 != ht:
            open(html_path, "w", encoding="utf-8").write(ht2)
            print("  Updated", html_path)
PYFE

sleep 2
echo "=== Live check ==="
for u in "https://argan.fun/api/artifacts"; do
  code="$(curl -s -o /dev/null -w '%{http_code}' --max-time 6 "$u" 2>/dev/null || echo ERR)"
  echo "  $u -> HTTP $code"
done
echo "DONE! (Backup: $BACKUP)"
if [[ -f "$SELF_PATH" ]] && [[ "${KEEP_SELF:-0}" != "1" ]]; then
  rm -f -- "$SELF_PATH" && echo "Self-deleted: $SELF_PATH"
fi
