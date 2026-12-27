#!/usr/bin/env bash
set -euo pipefail

# One-time, idempotent, self-deleting script for argan.fun:
#   1. Lowers chunk upload size to 700 KB across dev/beta/stable (passes Nginx 1m default, works up to 10 GB)
#   2. Adds a SAFE, allow-listed Admin Approval Queue to backend/app.py (NO sudo, NO NOPASSWD, NO root shell!)
#        - MCP / admin can QUEUE a pending action (POST /api/admin/action-queue)
#        - ONLY a logged-in admin session in admin.html can APPROVE & EXECUTE or REJECT it
#        - Allowed non-root actions: reload_backend, promote_file, patch_frontend_text, update_artifact_network, run_info
#   3. Ensures admin.html loads js/argan-artifacts-nav.js?v=20261226q1 and bumps artifacts.html cache
#   4. Backups app.py, checks py_compile, reloads Gunicorn via /proc, self-deletes on success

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
orig = src

marker = "ARGAN_PATCH_ADMIN_ACTION_QUEUE_START"
if marker not in src:
    block = '''
# === ARGAN_PATCH_ADMIN_ACTION_QUEUE_START ===
def _init_admin_action_queue():
    with sqlite3.connect(DB_PATH) as conn:
        conn.execute("""
            CREATE TABLE IF NOT EXISTS admin_action_queue (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                action_type TEXT NOT NULL,
                target TEXT NOT NULL DEFAULT '',
                payload_json TEXT NOT NULL DEFAULT '{}',
                reason TEXT NOT NULL DEFAULT '',
                requested_by TEXT NOT NULL DEFAULT 'mcp',
                status TEXT NOT NULL DEFAULT 'pending',
                result_text TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL,
                decided_at TEXT DEFAULT '',
                decided_by TEXT DEFAULT ''
            )
        """)
        conn.commit()


_init_admin_action_queue()


def _aq_is_admin_session():
    sess_user = get_session_user()
    if sess_user and (sess_user.get("is_admin") or str(sess_user.get("role") or "").lower() == "admin"):
        return sess_user
    return None


def _aq_safe_channel_root(ch: str) -> str:
    c = str(ch or "").strip().lower()
    if c == "dev":
        return os.path.realpath(os.path.join(BASE_DIR, "..", "frontend", "dev"))
    if c == "beta":
        return os.path.realpath(os.path.join(BASE_DIR, "..", "frontend", "beta"))
    if c == "stable":
        st = os.path.realpath(os.path.join(BASE_DIR, "..", "frontend", "stable"))
        return st if os.path.isdir(st) else os.path.realpath(os.path.join(BASE_DIR, "..", "frontend"))
    return ""


def _aq_execute_allowed_action(action_type: str, target: str, payload: dict, approver: str) -> tuple:
    if action_type == "reload_backend":
        try:
            r = subprocess.run(["python3", "-m", "py_compile", os.path.join(BASE_DIR, "app.py")],
                               capture_output=True, text=True, timeout=15)
            if r.returncode != 0:
                return False, f"py_compile failed: {r.stderr[:400]}"
            sent = []
            for name in os.listdir("/proc"):
                if not name.isdigit():
                    continue
                try:
                    cmd = open(f"/proc/{name}/cmdline", "rb").read().replace(b"\\x00", b" ").decode("utf-8", "ignore")
                    if "gunicorn" in cmd and "app" in cmd:
                        status_txt = open(f"/proc/{name}/status", "r", encoding="utf-8", errors="ignore").read()
                        m = re.search(r"^PPid:\\s+(\\d+)", status_txt, re.M)
                        ppid = m.group(1) if m else "0"
                        pcmd = ""
                        if os.path.isfile(f"/proc/{ppid}/cmdline"):
                            pcmd = open(f"/proc/{ppid}/cmdline", "rb").read().replace(b"\\x00", b" ").decode("utf-8", "ignore")
                        if "gunicorn" not in pcmd:
                            os.kill(int(name), 1)  # SIGHUP
                            sent.append(name)
                except Exception:
                    pass
            return True, f"py_compile OK, SIGHUP sent to PIDs: {', '.join(sent) or 'none'}"
        except Exception as e:
            return False, str(e)

    if action_type == "promote_file":
        src_ch = str(payload.get("from_channel") or "dev")
        dst_ch = str(payload.get("to_channel") or "stable")
        rel = str(target or payload.get("rel_path") or "").replace("\\\\", "/").lstrip("/")
        if not rel or ".." in rel.split("/"):
            return False, "Neplatná relativní cesta."
        sroot = _aq_safe_channel_root(src_ch)
        droot = _aq_safe_channel_root(dst_ch)
        if not sroot or not droot:
            return False, "Neplatný kanál (dev/beta/stable)."
        sp = os.path.realpath(os.path.join(sroot, rel))
        dp = os.path.realpath(os.path.join(droot, rel))
        if not sp.startswith(sroot + os.sep) or not dp.startswith(droot + os.sep):
            return False, "Cesta mimo kořen kanálu."
        if os.path.isdir(sp):
            if os.path.exists(dp):
                shutil.rmtree(dp)
            shutil.copytree(sp, dp)
            return True, f"Složka zkopírována: {src_ch}/{rel} -> {dst_ch}/{rel}"
        if os.path.isfile(sp):
            os.makedirs(os.path.dirname(dp), exist_ok=True)
            shutil.copy2(sp, dp)
            return True, f"Soubor zkopírován: {src_ch}/{rel} -> {dst_ch}/{rel}"
        return False, f"Zdroj nenalezen: {src_ch}/{rel}"

    if action_type == "patch_frontend_text":
        ch = str(payload.get("channel") or "dev")
        rel = str(target or payload.get("rel_path") or "").replace("\\\\", "/").lstrip("/")
        find_s = str(payload.get("find") or "")
        rep_s = str(payload.get("replace") or "")
        if not rel or ".." in rel.split("/") or not rel.lower().endswith((".html", ".htm", ".css", ".js", ".json")):
            return False, "Nepovolená cesta nebo přípona (jen html/css/js/json)."
        if not find_s:
            return False, "Chybí hledaný text (find)."
        root = _aq_safe_channel_root(ch)
        fp = os.path.realpath(os.path.join(root, rel))
        if not root or not fp.startswith(root + os.sep) or not os.path.isfile(fp):
            return False, "Cílový soubor nenalezen."
        txt = open(fp, "r", encoding="utf-8").read()
        if find_s not in txt:
            return False, "Hledaný text nebyl v souboru nalezen."
        open(fp, "w", encoding="utf-8").write(txt.replace(find_s, rep_s, 1))
        return True, f"Nahrazeno v {ch}/{rel}"

    if action_type == "update_artifact_network":
        clean_slug = re.sub(r"[^a-z0-9-]+", "", str(target or payload.get("slug") or "").lower())[:64]
        allow = bool(payload.get("allow_network"))
        now_iso = datetime.utcnow().strftime("%Y-%m-%dT%H:%M:%SZ")
        with sqlite3.connect(DB_PATH) as conn:
            cur = conn.execute(
                "UPDATE artifacts SET allow_network=?, network_request_status=?, network_approved_by=?, network_approved_at=?, updated_at=? WHERE slug=?",
                (1 if allow else 0, "approved" if allow else "rejected", approver if allow else "", now_iso if allow else "", now_iso, clean_slug),
            )
            conn.commit()
            if cur.rowcount == 0:
                return False, f"Artefakt nenalezen: {clean_slug}"
        _dump_artifacts_metadata_json()
        return True, f"allow_network={'1' if allow else '0'} pro {clean_slug}"

    if action_type == "run_info":
        st = shutil.disk_usage(BASE_DIR)
        free_gb = st.free / (1024 ** 3)
        tot_gb = st.total / (1024 ** 3)
        with sqlite3.connect(DB_PATH) as conn:
            cnt = conn.execute("SELECT COUNT(*) FROM artifacts").fetchone()[0]
        return True, f"Disk volné: {free_gb:.1f} GB / {tot_gb:.1f} GB · Artefaktů: {cnt}"

    return False, f"Nepovolený typ akce: {action_type}"


@app.route("/api/admin/action-queue", methods=["GET"])
def api_admin_action_queue_list():
    if not _aq_is_admin_session():
        return jsonify({"ok": False, "error": "Vyžaduje přihlášeného administrátora."}), 403
    _init_admin_action_queue()
    with sqlite3.connect(DB_PATH) as conn:
        conn.row_factory = sqlite3.Row
        rows = conn.execute("SELECT * FROM admin_action_queue ORDER BY CASE WHEN status='pending' THEN 0 ELSE 1 END, id DESC LIMIT 50").fetchall()
    items = []
    for r in rows:
        d = dict(r)
        try:
            d["payload"] = json.loads(d.get("payload_json") or "{}")
        except Exception:
            d["payload"] = {}
        items.append(d)
    return jsonify({"ok": True, "items": items}), 200


@app.route("/api/admin/action-queue", methods=["POST"])
def api_admin_action_queue_create():
    # Admin session OR valid MCP token may QUEUE a pending action (never auto-executes!)
    admin_u = _aq_is_admin_session()
    mcp_ok = False
    if not admin_u and "_verify_mcp_token" in globals():
        try:
            mcp_ok = bool(_verify_mcp_token())
        except Exception:
            mcp_ok = False
    if not admin_u and not mcp_ok:
        return jsonify({"ok": False, "error": "Vyžaduje admin session nebo platný MCP token."}), 403
    _init_admin_action_queue()
    data = request.get_json(force=True, silent=True) or {}
    action_type = str(data.get("action_type") or "").strip()
    allowed = ("reload_backend", "promote_file", "patch_frontend_text", "update_artifact_network", "run_info")
    if action_type not in allowed:
        return jsonify({"ok": False, "error": f"Nepovolený typ akce. Povolené: {', '.join(allowed)}"}), 400
    target = str(data.get("target") or "").strip()[:240]
    reason = str(data.get("reason") or "").strip()[:400]
    payload = data.get("payload") if isinstance(data.get("payload"), dict) else {}
    req_by = (admin_u.get("username") if admin_u else "mcp") or "mcp"
    now_iso = datetime.utcnow().strftime("%Y-%m-%dT%H:%M:%SZ")
    with sqlite3.connect(DB_PATH) as conn:
        cur = conn.execute(
            "INSERT INTO admin_action_queue (action_type, target, payload_json, reason, requested_by, status, created_at) VALUES (?, ?, ?, ?, ?, 'pending', ?)",
            (action_type, target, json.dumps(payload, ensure_ascii=False), reason, req_by, now_iso),
        )
        conn.commit()
        aid = cur.lastrowid
    return jsonify({"ok": True, "id": aid, "status": "pending"}), 201


@app.route("/api/admin/action-queue/<int:aid>/approve", methods=["POST"])
def api_admin_action_queue_approve(aid):
    # ONLY a logged-in admin session in the web panel may approve & execute!
    admin_u = _aq_is_admin_session()
    if not admin_u:
        return jsonify({"ok": False, "error": "Schválit může pouze přihlášený administrátor ve webovém panelu."}), 403
    _init_admin_action_queue()
    with sqlite3.connect(DB_PATH) as conn:
        conn.row_factory = sqlite3.Row
        row = conn.execute("SELECT * FROM admin_action_queue WHERE id = ?", (aid,)).fetchone()
    if not row:
        return jsonify({"ok": False, "error": "Požadavek nenalezen."}), 404
    if row["status"] != "pending":
        return jsonify({"ok": False, "error": f"Požadavek už má stav: {row['status']}"}), 400
    try:
        payload = json.loads(row["payload_json"] or "{}")
    except Exception:
        payload = {}
    approver = admin_u.get("username") or "admin"
    ok, result_text = _aq_execute_allowed_action(row["action_type"], row["target"], payload, approver)
    new_status = "executed" if ok else "failed"
    now_iso = datetime.utcnow().strftime("%Y-%m-%dT%H:%M:%SZ")
    with sqlite3.connect(DB_PATH) as conn:
        conn.execute(
            "UPDATE admin_action_queue SET status=?, result_text=?, decided_at=?, decided_by=? WHERE id=?",
            (new_status, str(result_text)[:1000], now_iso, approver, aid),
        )
        conn.commit()
    return jsonify({"ok": ok, "id": aid, "status": new_status, "result": result_text}), (200 if ok else 500)


@app.route("/api/admin/action-queue/<int:aid>/reject", methods=["POST"])
def api_admin_action_queue_reject(aid):
    admin_u = _aq_is_admin_session()
    if not admin_u:
        return jsonify({"ok": False, "error": "Vyžaduje přihlášeného administrátora."}), 403
    _init_admin_action_queue()
    now_iso = datetime.utcnow().strftime("%Y-%m-%dT%H:%M:%SZ")
    with sqlite3.connect(DB_PATH) as conn:
        cur = conn.execute(
            "UPDATE admin_action_queue SET status='rejected', decided_at=?, decided_by=? WHERE id=? AND status='pending'",
            (now_iso, admin_u.get("username") or "admin", aid),
        )
        conn.commit()
        if cur.rowcount == 0:
            return jsonify({"ok": False, "error": "Čekající požadavek nenalezen."}), 404
    return jsonify({"ok": True, "id": aid, "status": "rejected"}), 200
# === ARGAN_PATCH_ADMIN_ACTION_QUEUE_END ===
'''
    m = re.search(r'^if\s+__name__\s*==\s*["\x27]__main__["\x27]\s*:', src, re.M)
    src = (src[:m.start()] + "\n" + block + "\n" + src[m.start():]) if m else (src.rstrip() + "\n" + block + "\n")
    print("[2/4] Added safe allow-listed Admin Action Queue endpoints.")
else:
    print("[2/4] Admin Action Queue already present.")

if src != orig:
    open(app_path, "w", encoding="utf-8").write(src)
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

echo "[4b/4] Applying 700 KB chunk fix & updating admin.html + cache versions across dev/beta/stable..."
python3 - << 'PYFE'
import os, re

FE_ROOTS = [
    "/projekty/argan/frontend/dev",
    "/projekty/argan/frontend/beta",
    "/projekty/argan/frontend/stable",
    "/projekty/argan/frontend",
]

for root in FE_ROOTS:
    js_path = os.path.join(root, "js", "argan-artifacts.js")
    if os.path.isfile(js_path):
        js = open(js_path, "r", encoding="utf-8").read()
        js2 = re.sub(
            r"const CHUNK_SIZE_BYTES\s*=\s*[^;]+;",
            "const CHUNK_SIZE_BYTES = 700 * 1024; // 700 KB (fits under Nginx 1m default)",
            js,
            count=1,
        )
        if js2 != js:
            open(js_path, "w", encoding="utf-8").write(js2)
            print("  700KB chunk fix:", js_path)

    html_path = os.path.join(root, "artifacts.html")
    if os.path.isfile(html_path):
        ht = open(html_path, "r", encoding="utf-8").read()
        ht2 = re.sub(r"argan-artifacts\.js\?v=[^\"']+", "argan-artifacts.js?v=20261226q1", ht)
        if ht2 != ht:
            open(html_path, "w", encoding="utf-8").write(ht2)
            print("  Cache bumped:", html_path)

    adm_path = os.path.join(root, "admin.html")
    if os.path.isfile(adm_path):
        ad = open(adm_path, "r", encoding="utf-8").read()
        if "argan-artifacts-nav.js" not in ad and "</body>" in ad:
            ad = ad.replace("</body>", '    <script src="js/argan-artifacts-nav.js?v=20261226q1"></script>\n</body>', 1)
            open(adm_path, "w", encoding="utf-8").write(ad)
            print("  Injected argan-artifacts-nav.js into", adm_path)
        else:
            ad2 = re.sub(r"argan-artifacts-nav\.js\?v=[^\"']+", "argan-artifacts-nav.js?v=20261226q1", ad)
            if ad2 != ad:
                open(adm_path, "w", encoding="utf-8").write(ad2)
                print("  Bumped argan-artifacts-nav.js cache in", adm_path)
PYFE

sleep 2
echo "=== Live check ==="
for u in "https://argan.fun/api/artifacts" "https://argan.fun/api/admin/action-queue"; do
  code="$(curl -s -o /dev/null -w '%{http_code}' --max-time 6 "$u" 2>/dev/null || echo ERR)"
  echo "  $u -> HTTP $code"
done
echo "DONE! (Backup: $BACKUP)"
if [[ -f "$SELF_PATH" ]] && [[ "${KEEP_SELF:-0}" != "1" ]]; then
  rm -f -- "$SELF_PATH" && echo "Self-deleted: $SELF_PATH"
fi
