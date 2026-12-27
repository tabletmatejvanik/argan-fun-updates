#!/usr/bin/env bash
set -euo pipefail

# One-shot, idempotent server installer for argan.fun:
#   1) Backs up /projekty/argan/backend/app.py
#   2) Safely injects Artefakty API (/api/artifacts*) and User Themes API (/api/user/themes*)
#   3) Checks syntax via py_compile (auto-restores backup on error)
#   4) Sends SIGHUP to Gunicorn master via pure /proc scan (no pgrep required)
#   5) Prints live endpoint status checks
#
# Usage:
#   bash apply-all-patches.sh
#   # or custom path:
#   ARGAN_APP_PY=/path/to/backend/app.py bash apply-all-patches.sh

APP_PY="${ARGAN_APP_PY:-/projekty/argan/backend/app.py}"
SELF_PATH="$(readlink -f "$0" 2>/dev/null || printf '%s' "$0")"

if [[ ! -f "$APP_PY" ]]; then
  echo "ERROR: File not found: $APP_PY" >&2
  exit 1
fi

BACKUP="${APP_PY}.bak.$(date +%Y%m%d_%H%M%S)"
cp -a "$APP_PY" "$BACKUP"
echo "[1/4] Backup created: $BACKUP"

TMPDIR="$(mktemp -d)"
trap 'rm -rf "$TMPDIR"' EXIT

cat << 'ARGAN_ARTIFACTS_EOF' > "$TMPDIR/artifacts_patch.py"
# === ARGAN_PATCH_ARTIFACTS_START ===
"""
Argan Portal — Artefakty Backend Module (drop-in patch for /projekty/argan/backend/app.py)

Použití:
  1. Vlož tento blok do /projekty/argan/backend/app.py těsně před řádek:
         if __name__ == "__main__":
     (nebo ulož jako backend/artifacts_patch.py a zaregistruj).
  2. Zkontroluj syntaxi:
         python3 -m py_compile /projekty/argan/backend/app.py
  3. Zavolej argan_reload_backend (SIGHUP Gunicorn).

Využívá existující objekty v backend/app.py:
  app, DB_PATH, BASE_DIR, jsonify, request, make_response, send_file,
  sqlite3, os, json, re, hashlib, secrets, datetime,
  get_session_user, _load_local_mail_cfg, _smtp_send_email_message
"""

# ==============================================================================
# ARTEFAKTY API (/api/artifacts + /api/admin/artifacts)
# ==============================================================================

ARTIFACTS_STORAGE_DIR = os.path.join(BASE_DIR, "artifacts_storage")
ARTIFACTS_ARGAN_DIR = os.path.join(ARTIFACTS_STORAGE_DIR, "argan")
ARTIFACTS_COMMUNITY_DIR = os.path.join(ARTIFACTS_STORAGE_DIR, "community")
ARTIFACTS_META_JSON = os.path.join(ARTIFACTS_STORAGE_DIR, "metadata.json")
ARTIFACTS_MAX_BYTES = 4 * 1024 * 1024  # 4 MB

ARTIFACTS_BLOCK_RULES = [
    ("parent_access", "Přístup k nadřazenému oknu/DOM (parent/top/frameElement)", r"\b(?:window\s*\.\s*)?(?:parent|top)\s*\.\s*(?:document|localStorage|sessionStorage|location|fetch|eval|postMessage\s*\(\s*['\"]admin)|\bframeElement\b"),
    ("storage_cookie_theft", "Pokus o čtení tokenů, cookies nebo localStorage portálu", r"\b(?:argan_session|argan_device|argan_admin|argan_mcp_token)\b|document\s*\.\s*cookie"),
    ("admin_api_call", "Pokus o volání interních admin/MCP API portálu", r"/api/(?:admin|mcp|mail|auth/login|auth/me)\b"),
    ("obfuscated_exec", "Podezřelé obfuskované spouštění kódu (eval/Function + atob)", r"(?:\beval\s*\(\s*atob\b|\bnew\s+Function\s*\(|\batob\s*\([^)]{120,})"),
    ("active_embed", "Zakázané pluginové/legacy objekty (<object>, <embed>, <applet>)", r"<\s*(?:object|embed|applet)\b"),
    ("base_hijack", "Nebezpečný tag <base href=...> (přesměrování relativních cest)", r"<\s*base\b[^>]*href\s*="),
]

ARTIFACTS_WARN_RULES = [
    ("network_call", "Síťové volání (fetch/XHR/WebSocket/sendBeacon) – v sandbox CSP bude blokováno", r"\b(?:fetch|XMLHttpRequest|WebSocket|EventSource|sendBeacon)\s*\("),
    ("meta_refresh", "Automatické přesměrování přes <meta http-equiv='refresh'>", r"http-equiv\s*=\s*['\"]?refresh"),
    ("external_script", "Externí <script src=...> – může být blokováno v sandboxu", r"<\s*script\b[^>]*\bsrc\s*=\s*['\"]?https?://"),
    ("doc_write", "Použití document.write()", r"\bdocument\s*\.\s*write(?:ln)?\s*\("),
]


def _init_artifacts_storage():
    os.makedirs(ARTIFACTS_ARGAN_DIR, exist_ok=True)
    os.makedirs(ARTIFACTS_COMMUNITY_DIR, exist_ok=True)
    with sqlite3.connect(DB_PATH) as conn:
        conn.execute("""
            CREATE TABLE IF NOT EXISTS artifacts (
                slug TEXT PRIMARY KEY,
                title TEXT NOT NULL,
                description TEXT NOT NULL,
                author TEXT NOT NULL DEFAULT 'Anonym',
                source TEXT NOT NULL CHECK (source IN ('argan', 'community')),
                tags_json TEXT NOT NULL DEFAULT '[]',
                status TEXT NOT NULL DEFAULT 'approved' CHECK (status IN ('approved', 'pending', 'hidden')),
                featured INTEGER NOT NULL DEFAULT 0,
                file_path TEXT DEFAULT '',
                entry_url TEXT DEFAULT '',
                thumb_url TEXT DEFAULT '',
                file_size INTEGER NOT NULL DEFAULT 0,
                sha256 TEXT DEFAULT '',
                security_status TEXT NOT NULL DEFAULT 'pass',
                security_findings_json TEXT NOT NULL DEFAULT '[]',
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            )
        """)
        conn.commit()
    _sync_official_argan_artifacts()


def _load_official_manifest_candidates():
    candidates = [
        os.path.abspath(os.path.join(BASE_DIR, "..", "frontend", "artefakty", "index.json")),
        os.path.abspath(os.path.join(BASE_DIR, "..", "frontend", "dev", "artefakty", "index.json")),
    ]
    for path in candidates:
        if os.path.isfile(path):
            try:
                with open(path, "r", encoding="utf-8") as f:
                    data = json.load(f)
                if isinstance(data, list) and data:
                    return data
            except Exception:
                pass
    return [{
        "slug": "sz-d1-neon",
        "title": "SŽ D1 Neon – Návěstidla, značky a simulátor",
        "description": "Interaktivní výuková aplikace českých železničních návěstí SŽ D1.",
        "author": "arga(n)",
        "source": "argan",
        "tags": ["železnice", "SŽ D1", "simulátor"],
        "featured": True,
        "status": "approved",
        "entry_url": "artefakty/sz-d1-neon/index.html",
        "thumb_url": "artefakty/sz-d1-neon/thumb.svg",
        "created_at": "2026-12-25T14:00:00Z",
        "updated_at": "2026-12-25T14:00:00Z",
    }]


def _sync_official_argan_artifacts():
    now_iso = datetime.utcnow().strftime("%Y-%m-%dT%H:%M:%SZ")
    items = _load_official_manifest_candidates()
    with sqlite3.connect(DB_PATH) as conn:
        cur = conn.cursor()
        for item in items:
            slug = re.sub(r"[^a-z0-9-]+", "-", str(item.get("slug") or "").lower()).strip("-")[:64]
            if not slug:
                continue
            cur.execute("SELECT slug FROM artifacts WHERE slug = ?", (slug,))
            exists = cur.fetchone()
            tags_json = json.dumps(item.get("tags") or [], ensure_ascii=False)
            if not exists:
                cur.execute("""
                    INSERT INTO artifacts
                    (slug, title, description, author, source, tags_json, status, featured,
                     file_path, entry_url, thumb_url, file_size, sha256, security_status,
                     security_findings_json, created_at, updated_at)
                    VALUES (?, ?, ?, ?, 'argan', ?, 'approved', ?, '', ?, ?, 0, '', 'verified', '[]', ?, ?)
                """, (
                    slug,
                    str(item.get("title") or slug)[:120],
                    str(item.get("description") or "")[:1000],
                    str(item.get("author") or "arga(n)")[:60],
                    tags_json,
                    1 if item.get("featured") else 0,
                    str(item.get("entry_url") or f"artefakty/{slug}/index.html")[:240],
                    str(item.get("thumb_url") or f"artefakty/{slug}/thumb.svg")[:240],
                    str(item.get("created_at") or now_iso),
                    str(item.get("updated_at") or now_iso),
                ))
        conn.commit()
    _dump_artifacts_metadata_json()


def _dump_artifacts_metadata_json():
    try:
        with sqlite3.connect(DB_PATH) as conn:
            conn.row_factory = sqlite3.Row
            rows = conn.execute("SELECT * FROM artifacts ORDER BY featured DESC, created_at DESC").fetchall()
        data = {"argan": [], "community": []}
        for r in rows:
            item = _artifact_row_to_dict(r)
            data["argan" if item["source"] == "argan" else "community"].append(item)
        with open(ARTIFACTS_META_JSON, "w", encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False, indent=2)
    except Exception:
        pass


def _artifact_row_to_dict(row) -> dict:
    try:
        tags = json.loads(row["tags_json"] or "[]")
    except Exception:
        tags = []
    try:
        findings = json.loads(row["security_findings_json"] or "[]")
    except Exception:
        findings = []
    return {
        "slug": row["slug"],
        "title": row["title"],
        "description": row["description"],
        "author": row["author"],
        "source": row["source"],
        "tags": tags if isinstance(tags, list) else [],
        "status": row["status"],
        "featured": bool(row["featured"]),
        "entry_url": row["entry_url"] or f"/api/artifacts/{row['slug']}/raw",
        "thumb_url": row["thumb_url"] or "",
        "file_size": int(row["file_size"] or 0),
        "sha256": row["sha256"] or "",
        "security_status": row["security_status"] or "pass",
        "security_findings": findings if isinstance(findings, list) else [],
        "sandbox_mode": "allow-scripts",
        "created_at": row["created_at"],
        "updated_at": row["updated_at"],
    }


def _scan_artifact_html(html_text: str) -> tuple:
    findings = []
    status = "pass"
    for rule_id, msg, pattern in ARTIFACTS_BLOCK_RULES:
        m = re.search(pattern, html_text, flags=re.IGNORECASE)
        if m:
            line = html_text[:m.start()].count("\n") + 1
            findings.append({"severity": "block", "rule": rule_id, "line": line, "message": msg})
            status = "blocked"
    for rule_id, msg, pattern in ARTIFACTS_WARN_RULES:
        m = re.search(pattern, html_text, flags=re.IGNORECASE)
        if m:
            line = html_text[:m.start()].count("\n") + 1
            findings.append({"severity": "warn", "rule": rule_id, "line": line, "message": msg})
            if status == "pass":
                status = "warn"
    return status, findings


def _slugify_artifact(title: str) -> str:
    import unicodedata
    norm = unicodedata.normalize("NFKD", title).encode("ascii", "ignore").decode("ascii")
    base = re.sub(r"[^a-z0-9]+", "-", norm.lower()).strip("-")[:42] or "artefakt"
    return f"{base}-{secrets.token_hex(3)}"


def _notify_admin_new_artifact(item: dict):
    try:
        with sqlite3.connect(DB_PATH) as conn:
            cur = conn.cursor()
            cfg = _load_local_mail_cfg(cur)
        if not (cfg.get("smtp_host") and cfg.get("smtp_user") and cfg.get("smtp_pass")):
            return False
        admin_to = cfg.get("email_address") or "admin@argan.fun"
        subj = f"[arga(n)] Nový komunitní artefakt: {item['title']}"
        txt = (
            f"Byl nahrán nový komunitní HTML artefakt.\n\n"
            f"Název: {item['title']}\n"
            f"Autor: {item['author']}\n"
            f"Slug: {item['slug']}\n"
            f"Velikost: {item['file_size']} B\n"
            f"Security scan: {item['security_status']}\n"
            f"Nálezy: {len(item.get('security_findings') or [])}\n"
            f"Otevřít v adminu: https://argan.fun/admin.html\n"
        )
        _smtp_send_email_message(cfg, admin_to, subj, txt)
        return True
    except Exception:
        return False


_init_artifacts_storage()


@app.route("/api/artifacts", methods=["GET"])
def api_artifacts_list():
    source = str(request.args.get("source") or "all").strip().lower()
    query = str(request.args.get("q") or "").strip().lower()
    sort_by = str(request.args.get("sort") or "newest").strip().lower()

    with sqlite3.connect(DB_PATH) as conn:
        conn.row_factory = sqlite3.Row
        rows = conn.execute("SELECT * FROM artifacts WHERE status = 'approved'").fetchall()

    all_items = [_artifact_row_to_dict(r) for r in rows]
    counts = {
        "all": len(all_items),
        "argan": sum(1 for x in all_items if x["source"] == "argan"),
        "community": sum(1 for x in all_items if x["source"] == "community"),
    }

    items = all_items
    if source in ("argan", "community"):
        items = [x for x in items if x["source"] == source]
    if query:
        items = [
            x for x in items
            if query in (f"{x['title']} {x['description']} {x['author']} {' '.join(x['tags'])}").lower()
        ]

    if sort_by == "title_asc":
        items.sort(key=lambda x: (0 if x["slug"] == "sz-d1-neon" and not query else 1, x["title"].lower()))
    elif sort_by == "title_desc":
        items.sort(key=lambda x: (0 if x["slug"] == "sz-d1-neon" and not query else 1, x["title"].lower()), reverse=False)
        head = [x for x in items if x["slug"] == "sz-d1-neon" and not query]
        rest = sorted([x for x in items if x not in head], key=lambda x: x["title"].lower(), reverse=True)
        items = head + rest
    else:
        # Featured SŽ D1 Neon always first when browsing default/Argan view
        items.sort(key=lambda x: x.get("created_at") or "", reverse=True)
        items.sort(key=lambda x: (0 if x["slug"] == "sz-d1-neon" else (1 if x["featured"] else 2)))

    return jsonify({"ok": True, "items": items, "counts": counts}), 200


@app.route("/api/artifacts/upload", methods=["POST"])
def api_artifacts_upload():
    title = str(request.form.get("title") or "").strip()[:120]
    description = str(request.form.get("description") or "").strip()[:1000]
    author = str(request.form.get("author") or "").strip()[:60] or "Anonym"
    tags_raw = str(request.form.get("tags") or "").strip()[:240]
    tags = [re.sub(r"\s+", " ", t.strip())[:24] for t in tags_raw.split(",") if t.strip()][:8]

    if len(title) < 3:
        return jsonify({"ok": False, "error": "Název musí mít alespoň 3 znaky."}), 400
    if len(description) < 10:
        return jsonify({"ok": False, "error": "Popis musí mít alespoň 10 znaků."}), 400

    up_file = request.files.get("file")
    if not up_file or not up_file.filename:
        return jsonify({"ok": False, "error": "Vyber HTML soubor (*.html / *.htm)."}), 400

    fname = os.path.basename(up_file.filename).lower()
    if not fname.endswith((".html", ".htm")):
        return jsonify({"ok": False, "error": "Povolené jsou pouze soubory s příponou .html nebo .htm."}), 400

    raw_bytes = up_file.read(ARTIFACTS_MAX_BYTES + 1)
    if not raw_bytes:
        return jsonify({"ok": False, "error": "Nahraný soubor je prázdný."}), 400
    if len(raw_bytes) > ARTIFACTS_MAX_BYTES:
        return jsonify({"ok": False, "error": f"Soubor je příliš velký (max {ARTIFACTS_MAX_BYTES // (1024*1024)} MB)."}), 400

    try:
        html_text = raw_bytes.decode("utf-8")
    except UnicodeDecodeError:
        html_text = raw_bytes.decode("utf-8", errors="replace")

    if not re.search(r"<\s*(?:!doctype\s+html|html|head|body|div|canvas|svg|script|style)\b", html_text, flags=re.IGNORECASE):
        return jsonify({"ok": False, "error": "Soubor nevypadá jako platný HTML dokument."}), 400

    sec_status, findings = _scan_artifact_html(html_text)
    if sec_status == "blocked":
        return jsonify({
            "ok": False,
            "error": "Upload zablokován bezpečnostní kontrolou.",
            "security_status": sec_status,
            "security_findings": findings,
        }), 400

    slug = _slugify_artifact(title)
    rel_path = f"community/{slug}.html"
    dest_path = os.path.realpath(os.path.join(ARTIFACTS_STORAGE_DIR, rel_path))
    if not dest_path.startswith(os.path.realpath(ARTIFACTS_COMMUNITY_DIR) + os.sep):
        return jsonify({"ok": False, "error": "Neplatná cílová cesta."}), 400

    with open(dest_path, "wb") as f:
        f.write(raw_bytes)

    now_iso = datetime.utcnow().strftime("%Y-%m-%dT%H:%M:%SZ")
    sha = hashlib.sha256(raw_bytes).hexdigest()
    entry_url = f"/api/artifacts/{slug}/raw"

    with sqlite3.connect(DB_PATH) as conn:
        conn.row_factory = sqlite3.Row
        conn.execute("""
            INSERT INTO artifacts
            (slug, title, description, author, source, tags_json, status, featured,
             file_path, entry_url, thumb_url, file_size, sha256, security_status,
             security_findings_json, created_at, updated_at)
            VALUES (?, ?, ?, ?, 'community', ?, 'approved', 0, ?, ?, '', ?, ?, ?, ?, ?, ?)
        """, (
            slug, title, description, author, json.dumps(tags, ensure_ascii=False),
            rel_path, entry_url, len(raw_bytes), sha, sec_status,
            json.dumps(findings, ensure_ascii=False), now_iso, now_iso
        ))
        conn.commit()
        row = conn.execute("SELECT * FROM artifacts WHERE slug = ?", (slug,)).fetchone()

    item = _artifact_row_to_dict(row)
    _dump_artifacts_metadata_json()
    notified = _notify_admin_new_artifact(item)
    return jsonify({"ok": True, "item": item, "notified_admin": notified}), 201


@app.route("/api/artifacts/<slug>/raw", methods=["GET"])
def api_artifacts_raw(slug):
    clean_slug = re.sub(r"[^a-z0-9-]+", "", str(slug or "").lower())[:64]
    with sqlite3.connect(DB_PATH) as conn:
        conn.row_factory = sqlite3.Row
        row = conn.execute("SELECT * FROM artifacts WHERE slug = ?", (clean_slug,)).fetchone()
    if not row:
        return jsonify({"error": "Artefakt nenalezen."}), 404
    if row["status"] != "approved":
        sess_user = get_session_user()
        if not sess_user or not sess_user.get("is_admin"):
            return jsonify({"error": "Artefakt není veřejně dostupný."}), 403
    if row["source"] != "community" or not row["file_path"]:
        return jsonify({"error": "Pro vestavěný artefakt použij přímou cestu."}), 400

    fp = os.path.realpath(os.path.join(ARTIFACTS_STORAGE_DIR, row["file_path"]))
    if not fp.startswith(os.path.realpath(ARTIFACTS_COMMUNITY_DIR) + os.sep) or not os.path.isfile(fp):
        return jsonify({"error": "Soubor artefaktu nebyl nalezen."}), 404

    with open(fp, "rb") as f:
        data = f.read()
    resp = make_response(data, 200)
    resp.headers["Content-Type"] = "text/html; charset=utf-8"
    resp.headers["X-Content-Type-Options"] = "nosniff"
    resp.headers["Cache-Control"] = "no-store, no-cache, must-revalidate, max-age=0"
    resp.headers["Referrer-Policy"] = "no-referrer"
    # Defense-in-depth: strict sandbox WITHOUT allow-same-origin
    resp.headers["Content-Security-Policy"] = (
        "sandbox allow-scripts; default-src 'none'; "
        "script-src 'unsafe-inline'; style-src 'unsafe-inline' https://fonts.googleapis.com; "
        "font-src https://fonts.gstatic.com data:; img-src data: blob: https:; "
        "media-src data: blob:; connect-src 'none'; form-action 'none'; base-uri 'none';"
    )
    return resp


@app.route("/api/admin/artifacts", methods=["GET"])
def api_admin_artifacts_list():
    sess_user = get_session_user()
    if not sess_user or not sess_user.get("is_admin"):
        return jsonify({"error": "Vyžaduje oprávnění administrátora."}), 403
    with sqlite3.connect(DB_PATH) as conn:
        conn.row_factory = sqlite3.Row
        rows = conn.execute("SELECT * FROM artifacts ORDER BY featured DESC, created_at DESC").fetchall()
    return jsonify({"ok": True, "items": [_artifact_row_to_dict(r) for r in rows]}), 200


@app.route("/api/admin/artifacts/<slug>/status", methods=["POST"])
def api_admin_artifacts_status(slug):
    sess_user = get_session_user()
    if not sess_user or not sess_user.get("is_admin"):
        return jsonify({"error": "Vyžaduje oprávnění administrátora."}), 403
    data = request.get_json(force=True, silent=True) or {}
    new_status = str(data.get("status") or "").strip().lower()
    if new_status not in ("approved", "pending", "hidden"):
        return jsonify({"error": "Neplatný stav (approved | pending | hidden)."}), 400
    clean_slug = re.sub(r"[^a-z0-9-]+", "", str(slug or "").lower())[:64]
    now_iso = datetime.utcnow().strftime("%Y-%m-%dT%H:%M:%SZ")
    with sqlite3.connect(DB_PATH) as conn:
        cur = conn.execute("UPDATE artifacts SET status = ?, updated_at = ? WHERE slug = ?", (new_status, now_iso, clean_slug))
        if cur.rowcount == 0:
            return jsonify({"error": "Artefakt nenalezen."}), 404
        conn.commit()
    _dump_artifacts_metadata_json()
    return jsonify({"ok": True, "slug": clean_slug, "status": new_status}), 200


@app.route("/api/admin/artifacts/<slug>", methods=["DELETE"])
def api_admin_artifacts_delete(slug):
    sess_user = get_session_user()
    if not sess_user or not sess_user.get("is_admin"):
        return jsonify({"error": "Vyžaduje oprávnění administrátora."}), 403
    clean_slug = re.sub(r"[^a-z0-9-]+", "", str(slug or "").lower())[:64]
    with sqlite3.connect(DB_PATH) as conn:
        conn.row_factory = sqlite3.Row
        row = conn.execute("SELECT * FROM artifacts WHERE slug = ?", (clean_slug,)).fetchone()
        if not row:
            return jsonify({"error": "Artefakt nenalezen."}), 404
        if row["source"] == "argan":
            return jsonify({"error": "Vestavěný Argan artefakt nelze smazat (lze pouze skrýt)."}), 400
        fp = os.path.realpath(os.path.join(ARTIFACTS_STORAGE_DIR, row["file_path"] or ""))
        if fp.startswith(os.path.realpath(ARTIFACTS_COMMUNITY_DIR) + os.sep) and os.path.isfile(fp):
            try:
                os.remove(fp)
            except Exception:
                pass
        conn.execute("DELETE FROM artifacts WHERE slug = ?", (clean_slug,))
        conn.commit()
    _dump_artifacts_metadata_json()
    return jsonify({"ok": True, "deleted": clean_slug}), 200
# === ARGAN_PATCH_ARTIFACTS_END ===
ARGAN_ARTIFACTS_EOF

cat << 'ARGAN_THEMES_EOF' > "$TMPDIR/themes_patch.py"
# === ARGAN_PATCH_USER_THEMES_START ===
"""
Ready-to-apply patch for /projekty/argan/backend/app.py
Adds per-account server-side style persistence (Admin-Made FREE + ULTRA custom styles).

Usage on the argan.fun server host:
    1) Append this block to /projekty/argan/backend/app.py (before `if __name__ == "__main__":`)
    2) python3 -m py_compile /projekty/argan/backend/app.py
    3) Reload Gunicorn (SIGHUP)

Never modifies existing `users` or `scores` tables — creates isolated `user_theme_prefs` table.
"""

USER_THEME_ADMIN_PRESETS = {
    "argan-default",
    "obsidian-acid",
    "cyber-cyan",
    "velvet-rose",
    "amber-noir",
    "arctic-slate",
}
USER_THEME_MAX_CUSTOM = 12
USER_THEME_HEX_RE = re.compile(r"^#[0-9a-fA-F]{6}$")
USER_THEME_ALLOWED_RADII = {"pill", "soft", "sharp"}


def _ensure_user_theme_table():
    with sqlite3.connect(DB_PATH) as conn:
        conn.execute("""
            CREATE TABLE IF NOT EXISTS user_theme_prefs (
                user_id INTEGER PRIMARY KEY,
                active_theme_id TEXT NOT NULL DEFAULT 'argan-default',
                custom_themes_json TEXT NOT NULL DEFAULT '[]',
                updated_at TEXT NOT NULL
            )
        """)
        conn.commit()


def _is_user_theme_ultra(sess_user) -> bool:
    if not sess_user:
        return False
    tier = str(sess_user.get("subscription") or "").strip().lower()
    role = str(sess_user.get("role") or "").strip().lower()
    return tier == "ultra" or bool(sess_user.get("is_admin")) or role == "admin"


def _load_user_theme_prefs(user_id: int):
    _ensure_user_theme_table()
    with sqlite3.connect(DB_PATH) as conn:
        row = conn.execute(
            "SELECT active_theme_id, custom_themes_json, updated_at FROM user_theme_prefs WHERE user_id = ?",
            (user_id,),
        ).fetchone()
    if not row:
        return "argan-default", [], ""
    active_id = str(row[0] or "argan-default")
    try:
        customs = json.loads(row[1] or "[]")
        if not isinstance(customs, list):
            customs = []
    except Exception:
        customs = []
    return active_id, customs, str(row[2] or "")


def _save_user_theme_prefs(user_id: int, active_id: str, customs: list):
    _ensure_user_theme_table()
    now_iso = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
    with sqlite3.connect(DB_PATH) as conn:
        conn.execute("""
            INSERT INTO user_theme_prefs (user_id, active_theme_id, custom_themes_json, updated_at)
            VALUES (?, ?, ?, ?)
            ON CONFLICT(user_id) DO UPDATE SET
                active_theme_id = excluded.active_theme_id,
                custom_themes_json = excluded.custom_themes_json,
                updated_at = excluded.updated_at
        """, (user_id, active_id, json.dumps(customs, ensure_ascii=False), now_iso))
        conn.commit()
    return now_iso


@app.route("/api/user/themes", methods=["GET"])
def api_user_themes_get():
    sess_user = get_session_user()
    if not sess_user:
        return jsonify({"ok": False, "logged_in": False, "active_theme_id": "argan-default", "custom_themes": [], "is_ultra": False}), 401
    active_id, customs, updated_at = _load_user_theme_prefs(sess_user["id"])
    return jsonify({
        "ok": True,
        "logged_in": True,
        "active_theme_id": active_id,
        "custom_themes": customs,
        "is_ultra": _is_user_theme_ultra(sess_user),
        "updated_at": updated_at,
    }), 200


@app.route("/api/user/themes/active", methods=["POST"])
def api_user_themes_set_active():
    sess_user = get_session_user()
    if not sess_user:
        return jsonify({"ok": False, "error": "Pro uložení stylu do účtu se přihlas."}), 401
    data = request.get_json(force=True, silent=True) or {}
    theme_id = str(data.get("active_theme_id") or "").strip()
    active_id, customs, _ = _load_user_theme_prefs(sess_user["id"])
    custom_ids = {str(c.get("id") or "") for c in customs if isinstance(c, dict)}

    if theme_id not in USER_THEME_ADMIN_PRESETS:
        if theme_id not in custom_ids:
            return jsonify({"ok": False, "error": "Neznámý styl."}), 400
        if not _is_user_theme_ultra(sess_user):
            return jsonify({"ok": False, "error": "Vlastní styly vyžadují předplatné ULTRA."}), 403

    updated_at = _save_user_theme_prefs(sess_user["id"], theme_id, customs)
    return jsonify({
        "ok": True,
        "active_theme_id": theme_id,
        "updated_at": updated_at,
    }), 200


@app.route("/api/user/themes/custom", methods=["POST"])
def api_user_themes_save_custom():
    sess_user = get_session_user()
    if not sess_user:
        return jsonify({"ok": False, "error": "Pro uložení vlastního stylu se přihlas."}), 401
    if not _is_user_theme_ultra(sess_user):
        return jsonify({"ok": False, "error": "Tvorba vlastních stylů je dostupná pouze v předplatném ULTRA."}), 403

    data = request.get_json(force=True, silent=True) or {}
    name = str(data.get("name") or "").strip()[:40] or "Můj ULTRA styl"
    bg = str(data.get("bg") or "").strip()
    text = str(data.get("text") or "").strip()
    accent = str(data.get("accent") or "").strip()
    radius = str(data.get("radius") or "pill").strip().lower()

    if not (USER_THEME_HEX_RE.match(bg) and USER_THEME_HEX_RE.match(text) and USER_THEME_HEX_RE.match(accent)):
        return jsonify({"ok": False, "error": "Barvy musí být ve formátu #RRGGBB."}), 400
    if radius not in USER_THEME_ALLOWED_RADII:
        radius = "pill"

    _, customs, _ = _load_user_theme_prefs(sess_user["id"])
    style_id = "ultra-" + hex(int(time.time() * 1000))[2:]
    entry = {
        "id": style_id,
        "name": name,
        "desc": f"{bg} · {text} · {accent}",
        "bg": bg,
        "text": text,
        "accent": accent,
        "radius": radius,
        "badge": "ULTRA · CUSTOM",
    }
    customs = [entry] + [c for c in customs if isinstance(c, dict) and c.get("id") != style_id]
    customs = customs[:USER_THEME_MAX_CUSTOM]
    updated_at = _save_user_theme_prefs(sess_user["id"], style_id, customs)
    return jsonify({
        "ok": True,
        "theme": entry,
        "active_theme_id": style_id,
        "custom_themes": customs,
        "updated_at": updated_at,
    }), 200


@app.route("/api/user/themes/custom/<style_id>", methods=["DELETE"])
def api_user_themes_delete_custom(style_id):
    sess_user = get_session_user()
    if not sess_user:
        return jsonify({"ok": False, "error": "Přihlas se."}), 401
    active_id, customs, _ = _load_user_theme_prefs(sess_user["id"])
    new_customs = [c for c in customs if isinstance(c, dict) and str(c.get("id") or "") != style_id]
    if len(new_customs) == len(customs):
        return jsonify({"ok": False, "error": "Styl nenalezen."}), 404
    new_active = "argan-default" if active_id == style_id else active_id
    updated_at = _save_user_theme_prefs(sess_user["id"], new_active, new_customs)
    return jsonify({
        "ok": True,
        "active_theme_id": new_active,
        "custom_themes": new_customs,
        "updated_at": updated_at,
    }), 200
# === ARGAN_PATCH_USER_THEMES_END ===
ARGAN_THEMES_EOF

python3 - "$APP_PY" "$TMPDIR/artifacts_patch.py" "$TMPDIR/themes_patch.py" << 'PYEOF'
import re, sys

app_path, art_path, thm_path = sys.argv[1], sys.argv[2], sys.argv[3]
src = open(app_path, "r", encoding="utf-8").read()
art = open(art_path, "r", encoding="utf-8").read()
thm = open(thm_path, "r", encoding="utf-8").read()

additions = []
if "ARGAN_PATCH_ARTIFACTS_START" not in src and "/api/artifacts/upload" not in src:
    additions.append(art)
    print("[2/4] Adding Artefakty API patch...")
else:
    print("[2/4] Artefakty API patch already present (skipped).")

if "ARGAN_PATCH_USER_THEMES_START" not in src and "/api/user/themes/custom" not in src:
    additions.append(thm)
    print("[2/4] Adding User Themes API patch...")
else:
    print("[2/4] User Themes API patch already present (skipped).")

if not additions:
    print("[2/4] Nothing to insert — already up to date.")
    raise SystemExit(0)

block = "\n\n" + "\n\n".join(additions) + "\n\n"
m = re.search(r'^if\s+__name__\s*==\s*["\x27]__main__["\x27]\s*:', src, re.M)
if m:
    new_src = src[:m.start()] + block + src[m.start():]
else:
    new_src = src.rstrip() + block

open(app_path, "w", encoding="utf-8").write(new_src)
print(f"[2/4] Updated {app_path} (+{len(new_src)-len(src)} bytes).")
PYEOF

echo "[3/4] Checking Python syntax..."
if ! python3 -m py_compile "$APP_PY"; then
  echo "ERROR: py_compile failed! Restoring backup..." >&2
  cp -a "$BACKUP" "$APP_PY"
  exit 1
fi
echo "[3/4] Syntax OK."

echo "[4/4] Reloading Gunicorn (pure /proc lookup)..."
RELOADED=0
for piddir in /proc/[0-9]*; do
  pid="${piddir##*/}"
  [[ -r "$piddir/cmdline" ]] || continue
  cmd="$(tr '\0' ' ' < "$piddir/cmdline" 2>/dev/null || true)"
  if [[ "$cmd" == *gunicorn* ]] && [[ "$cmd" == *app* ]]; then
    # Only signal the master process (PPid is not another gunicorn process)
    ppid="$(awk '/^PPid:/{print $2}' "$piddir/status" 2>/dev/null || echo 0)"
    pcmd=""
    if [[ -r "/proc/$ppid/cmdline" ]]; then
      pcmd="$(tr '\0' ' ' < "/proc/$ppid/cmdline" 2>/dev/null || true)"
    fi
    if [[ "$pcmd" != *gunicorn* ]]; then
      echo "  Sending SIGHUP to Gunicorn master PID $pid"
      kill -HUP "$pid" && RELOADED=1 || true
    fi
  fi
done

if [[ "$RELOADED" -eq 0 ]]; then
  echo "  Gunicorn master not auto-detected — restart your backend service manually (e.g. systemctl reload argan)."
else
  sleep 2
fi

echo "=== Live check ==="
for u in "http://127.0.0.1:5000/api/artifacts" "https://argan.fun/api/artifacts" "https://argan.fun/api/user/themes"; do
  code="$(curl -s -o /dev/null -w '%{http_code}' --max-time 6 "$u" 2>/dev/null || echo ERR)"
  echo "  $u -> HTTP $code"
done
echo "DONE! (Backup kept at $BACKUP)"
if [[ -f "$SELF_PATH" ]] && [[ "${KEEP_SELF:-0}" != "1" ]]; then
  rm -f -- "$SELF_PATH" && echo "Self-deleted: $SELF_PATH"
fi
