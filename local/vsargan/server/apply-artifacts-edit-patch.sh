#!/usr/bin/env bash
set -euo pipefail

# Self-deleting, idempotent patch for argan.fun:
#   - Adds owner_id column on artifacts table (never modifies users/scores)
#   - Adds GET /api/artifacts/mine (returns owned slugs + is_admin)
#   - Adds POST/PUT /api/artifacts/<slug>/update (strict owner/admin check)
#   - Adds 'argan-legacy' to USER_THEME_ADMIN_PRESETS if present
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

# 1) Allow argan-legacy preset in backend themes if patch present
if '"argon-legacy"' not in src and '"argan-legacy"' not in src and '"obsidian-acid"' in src:
    src = src.replace('"obsidian-acid",', '"argan-legacy",\n    "obsidian-acid",', 1)
    print("[2/4] Added 'argan-legacy' to USER_THEME_ADMIN_PRESETS.")

# 2) Record owner_id on new uploads if not already updated
owner_hook_marker = "ARGAN_PATCH_ARTIFACTS_EDIT_START"
if owner_hook_marker not in src:
    patch_block = '''
# === ARGAN_PATCH_ARTIFACTS_EDIT_START ===
def _ensure_artifact_owner_col():
    with sqlite3.connect(DB_PATH) as conn:
        cols = [r[1] for r in conn.execute("PRAGMA table_info(artifacts)").fetchall()]
        if "owner_id" not in cols:
            conn.execute("ALTER TABLE artifacts ADD COLUMN owner_id INTEGER")
            conn.commit()


_ensure_artifact_owner_col()


@app.route("/api/artifacts/mine", methods=["GET"])
def api_artifacts_mine():
    sess_user = get_session_user()
    if not sess_user:
        return jsonify({"ok": True, "logged_in": False, "slugs": [], "is_admin": False}), 200
    _ensure_artifact_owner_col()
    is_admin = bool(sess_user.get("is_admin")) or str(sess_user.get("role") or "").lower() == "admin"
    with sqlite3.connect(DB_PATH) as conn:
        if is_admin:
            rows = conn.execute("SELECT slug FROM artifacts").fetchall()
        else:
            rows = conn.execute("SELECT slug FROM artifacts WHERE owner_id = ?", (sess_user["id"],)).fetchall()
    return jsonify({"ok": True, "logged_in": True, "slugs": [r[0] for r in rows], "is_admin": is_admin}), 200


@app.route("/api/artifacts/<slug>/update", methods=["POST", "PUT"])
def api_artifacts_update(slug):
    sess_user = get_session_user()
    if not sess_user:
        return jsonify({"ok": False, "error": "Pro úpravu artefaktu se musíš přihlásit."}), 401

    _ensure_artifact_owner_col()
    clean_slug = re.sub(r"[^a-z0-9-]+", "", str(slug or "").lower())[:64]
    with sqlite3.connect(DB_PATH) as conn:
        conn.row_factory = sqlite3.Row
        row = conn.execute("SELECT * FROM artifacts WHERE slug = ?", (clean_slug,)).fetchone()
    if not row:
        return jsonify({"ok": False, "error": "Artefakt nenalezen."}), 404

    is_admin = bool(sess_user.get("is_admin")) or str(sess_user.get("role") or "").lower() == "admin"
    owner_id = row["owner_id"] if "owner_id" in row.keys() else None
    if not is_admin and (owner_id is None or int(owner_id) != int(sess_user["id"])):
        return jsonify({"ok": False, "error": "Tento artefakt může přepsat pouze jeho vlastník nebo admin."}), 403

    title = str(request.form.get("title") or row["title"]).strip()[:120]
    description = str(request.form.get("description") or row["description"]).strip()[:1000]
    author = str(request.form.get("author") or row["author"]).strip()[:60] or "Anonym"
    tags_raw = request.form.get("tags")
    if tags_raw is not None:
        tags = [re.sub(r"\\s+", " ", t.strip())[:24] for t in str(tags_raw).split(",") if t.strip()][:8]
        tags_json = json.dumps(tags, ensure_ascii=False)
    else:
        tags_json = row["tags_json"]

    if len(title) < 3:
        return jsonify({"ok": False, "error": "Název musí mít alespoň 3 znaky."}), 400
    if len(description) < 10:
        return jsonify({"ok": False, "error": "Popis musí mít alespoň 10 znaků."}), 400

    file_size = row["file_size"]
    sha = row["sha256"]
    sec_status = row["security_status"]
    sec_findings_json = row["security_findings_json"]

    up_file = request.files.get("file")
    if up_file and up_file.filename:
        if row["source"] != "community" and not str(row["file_path"] or "").startswith("community/"):
            return jsonify({"ok": False, "error": "Soubor vestavěného Argan artefaktu lze měnit jen přes deployment."}), 400
        fname = os.path.basename(up_file.filename).lower()
        if not fname.endswith((".html", ".htm")):
            return jsonify({"ok": False, "error": "Povolené jsou pouze soubory .html nebo .htm."}), 400
        raw_bytes = up_file.read(ARTIFACTS_MAX_BYTES + 1)
        if not raw_bytes:
            return jsonify({"ok": False, "error": "Soubor je prázdný."}), 400
        if len(raw_bytes) > ARTIFACTS_MAX_BYTES:
            return jsonify({"ok": False, "error": "Soubor přesahuje limit 4 MB."}), 400
        html_text = raw_bytes.decode("utf-8", errors="replace")
        if not re.search(r"<\\s*(?:!doctype\\s+html|html|head|body|div|canvas|svg|script|style)\\b", html_text, flags=re.IGNORECASE):
            return jsonify({"ok": False, "error": "Neplatná HTML struktura."}), 400
        sec_status, findings = _scan_artifact_html(html_text)
        if sec_status == "blocked":
            return jsonify({"ok": False, "error": "Aktualizace zablokována bezpečnostní kontrolou.", "security_findings": findings}), 400
        dest = os.path.realpath(os.path.join(ARTIFACTS_STORAGE_DIR, row["file_path"]))
        if not dest.startswith(os.path.realpath(ARTIFACTS_COMMUNITY_DIR) + os.sep):
            return jsonify({"ok": False, "error": "Neplatná cesta souboru."}), 400
        tmp_dest = dest + ".tmp"
        with open(tmp_dest, "wb") as f:
            f.write(raw_bytes)
        os.replace(tmp_dest, dest)
        file_size = len(raw_bytes)
        sha = hashlib.sha256(raw_bytes).hexdigest()
        sec_findings_json = json.dumps(findings, ensure_ascii=False)

    now_iso = datetime.utcnow().strftime("%Y-%m-%dT%H:%M:%SZ")
    with sqlite3.connect(DB_PATH) as conn:
        conn.row_factory = sqlite3.Row
        conn.execute("""
            UPDATE artifacts SET
                title = ?, description = ?, author = ?, tags_json = ?,
                file_size = ?, sha256 = ?, security_status = ?, security_findings_json = ?,
                updated_at = ?
            WHERE slug = ?
        """, (title, description, author, tags_json, file_size, sha, sec_status, sec_findings_json, now_iso, clean_slug))
        conn.commit()
        updated_row = conn.execute("SELECT * FROM artifacts WHERE slug = ?", (clean_slug,)).fetchone()

    item = _artifact_row_to_dict(updated_row)
    item["can_edit"] = True
    _dump_artifacts_metadata_json()
    return jsonify({"ok": True, "item": item}), 200
# === ARGAN_PATCH_ARTIFACTS_EDIT_END ===
'''
    # Allow serving admin-uploaded 'argan' artifacts stored under community/ or argan/ via /raw
    raw_guard_old = 'if row["source"] != "community" or not row["file_path"]:'
    raw_guard_new = 'if not row["file_path"] or not str(row["file_path"]).startswith(("community/", "argan/")):'
    if raw_guard_old in src:
        src = src.replace(raw_guard_old, raw_guard_new, 1)
        print("[2/4] Updated /raw handler to also serve admin-uploaded Argan Made artifacts.")

    # Auto-categorize admin uploads into source='argan' (Argan Made)
    needle = 'row = conn.execute("SELECT * FROM artifacts WHERE slug = ?", (slug,)).fetchone()'
    if needle in src and "SET owner_id =" not in src:
        hook = (
            '_sess_up = get_session_user()\n'
            '        if _sess_up:\n'
            '            _ensure_artifact_owner_col()\n'
            '            _up_is_admin = bool(_sess_up.get("is_admin")) or str(_sess_up.get("role") or "").lower() == "admin"\n'
            '            _up_source = "argan" if _up_is_admin else "community"\n'
            '            conn.execute("UPDATE artifacts SET owner_id = ?, source = ? WHERE slug = ?", (_sess_up["id"], _up_source, slug))\n'
            '            conn.commit()\n        '
            + needle
        )
        src = src.replace(needle, hook, 1)
        print("[2/4] Updated upload handler to auto-assign source='argan' for admins + record owner_id.")

    m = re.search(r'^if\s+__name__\s*==\s*["\x27]__main__["\x27]\s*:', src, re.M)
    if m:
        src = src[:m.start()] + "\n" + patch_block + "\n" + src[m.start():]
    else:
        src = src.rstrip() + "\n" + patch_block + "\n"
    print("[2/4] Added /api/artifacts/mine + /api/artifacts/<slug>/update + owner_id tracking.")
else:
    print("[2/4] Artifacts edit patch already present (skipped).")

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

echo "=== Live check ==="
for u in "https://argan.fun/api/artifacts/mine" "https://argan.fun/api/artifacts"; do
  code="$(curl -s -o /dev/null -w '%{http_code}' --max-time 6 "$u" 2>/dev/null || echo ERR)"
  echo "  $u -> HTTP $code"
done
echo "DONE! (Backup kept at $BACKUP)"
if [[ -f "$SELF_PATH" ]] && [[ "${KEEP_SELF:-0}" != "1" ]]; then
  rm -f -- "$SELF_PATH" && echo "Self-deleted: $SELF_PATH"
fi
