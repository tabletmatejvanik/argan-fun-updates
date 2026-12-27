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
