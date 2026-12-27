#!/usr/bin/env bash
set -euo pipefail

# Self-deleting, idempotent hotfix:
#   - Adds GET /api/artifacts/mine (returns { ok, logged_in, slugs, is_admin }) to backend/app.py
#   - Ensures admin bypass works even if localStorage argan_user is stale/missing
#   - Updates js/argan-artifacts.js across dev/beta/stable to refresh audit box once isAdminUser resolves
#   - Checks py_compile, reloads Gunicorn via /proc, deletes itself on success

APP_PY="${ARGAN_APP_PY:-/projekty/argan/backend/app.py}"
SELF_PATH="$(readlink -f "$0" 2>/dev/null || printf '%s' "$0")"

BACKUP="${APP_PY}.bak.$(date +%Y%m%d_%H%M%S)"
cp -a "$APP_PY" "$BACKUP"
echo "[1/3] Backup: $BACKUP"

python3 - "$APP_PY" << 'PYEOF'
import re, sys

p = sys.argv[1]
src = open(p, "r", encoding="utf-8").read()
orig = src

if '@app.route("/api/artifacts/mine"' not in src:
    block = '''
# === ARGAN_PATCH_ARTIFACTS_MINE_START ===
@app.route("/api/artifacts/mine", methods=["GET"])
def api_artifacts_mine():
    sess_user = get_session_user()
    if not sess_user:
        return jsonify({"ok": True, "logged_in": False, "slugs": [], "is_admin": False}), 200
    is_admin = bool(sess_user.get("is_admin")) or str(sess_user.get("role") or "").lower() == "admin"
    with sqlite3.connect(DB_PATH) as conn:
        cols = [r[1] for r in conn.execute("PRAGMA table_info(artifacts)").fetchall()]
        if is_admin:
            rows = conn.execute("SELECT slug FROM artifacts").fetchall()
        elif "owner_id" in cols:
            rows = conn.execute("SELECT slug FROM artifacts WHERE owner_id = ?", (sess_user["id"],)).fetchall()
        else:
            rows = []
    return jsonify({"ok": True, "logged_in": True, "slugs": [r[0] for r in rows], "is_admin": is_admin}), 200
# === ARGAN_PATCH_ARTIFACTS_MINE_END ===
'''
    m = re.search(r'^if\s+__name__\s*==\s*["\x27]__main__["\x27]\s*:', src, re.M)
    src = (src[:m.start()] + "\n" + block + "\n" + src[m.start():]) if m else (src.rstrip() + "\n" + block + "\n")
    print("[2/3] Added GET /api/artifacts/mine")
else:
    print("[2/3] /api/artifacts/mine already present")

if src != orig:
    open(p, "w", encoding="utf-8").write(src)
PYEOF

python3 -m py_compile "$APP_PY" || { cp -a "$BACKUP" "$APP_PY"; exit 1; }

for piddir in /proc/[0-9]*; do
  pid="${piddir##*/}"
  [[ -r "$piddir/cmdline" ]] || continue
  cmd="$(tr '\0' ' ' < "$piddir/cmdline" 2>/dev/null || true)"
  if [[ "$cmd" == *gunicorn* ]] && [[ "$cmd" == *app* ]]; then
    ppid="$(awk '/^PPid:/{print $2}' "$piddir/status" 2>/dev/null || echo 0)"
    pcmd=""
    [[ -r "/proc/$ppid/cmdline" ]] && pcmd="$(tr '\0' ' ' < "/proc/$ppid/cmdline" 2>/dev/null || true)"
    if [[ "$pcmd" != *gunicorn* ]]; then
      echo "  Reloading Gunicorn PID $pid"
      kill -HUP "$pid" || true
    fi
  fi
done

python3 - << 'PYFE'
import os

FE_ROOTS = [
    "/projekty/argan/frontend/dev",
    "/projekty/argan/frontend/beta",
    "/projekty/argan/frontend/stable",
    "/projekty/argan/frontend",
]

for root in FE_ROOTS:
    js_path = os.path.join(root, "js", "argan-artifacts.js")
    if not os.path.isfile(js_path):
        continue
    js = open(js_path, "r", encoding="utf-8").read()
    orig = js
    old_fn = """        if (editingItem) return;
        const submitBtn = document.getElementById('upload-submit-btn');"""
    new_fn = """        if (typeof selectedScan !== 'undefined' && selectedScan) {
            try { renderAuditBox(selectedScan, ''); } catch (_) {}
        }
        if (editingItem) return;
        const submitBtn = document.getElementById('upload-submit-btn');"""
    if "renderAuditBox(selectedScan, '')" not in js and old_fn in js:
        js = js.replace(old_fn, new_fn, 1)

    old_mine = """            const res = await fetch('/api/artifacts/mine', { credentials: 'same-origin', cache: 'no-store' });
            if (!res.ok) return;"""
    new_mine = """            const res = await fetch('/api/artifacts/mine', { credentials: 'same-origin', cache: 'no-store' });
            if (!res.ok) {
                try {
                    const meRes = await fetch('/api/auth/me', { credentials: 'same-origin', cache: 'no-store' });
                    if (meRes.ok) {
                        const me = await meRes.json();
                        const mu = me && (me.user || me);
                        if (mu && (mu.is_admin || String(mu.role || '').toLowerCase() === 'admin')) {
                            isAdminUser = true;
                            refreshPublishAdminUi();
                            renderCards();
                        }
                    }
                } catch (_) {}
                return;
            }"""
    if "/api/auth/me" not in js and old_mine in js:
        js = js.replace(old_mine, new_mine, 1)

    if js != orig:
        open(js_path, "w", encoding="utf-8").write(js)
        print("  Updated", js_path)
    else:
        print("  OK (no change):", js_path)
PYFE

sleep 2
for u in "https://argan.fun/api/artifacts/mine" "https://argan.fun/api/artifacts"; do
  code="$(curl -s -o /dev/null -w '%{http_code}' --max-time 6 "$u" 2>/dev/null || echo ERR)"
  echo "  $u -> HTTP $code"
done
echo "DONE!"
if [[ -f "$SELF_PATH" ]] && [[ "${KEEP_SELF:-0}" != "1" ]]; then
  rm -f -- "$SELF_PATH" && echo "Self-deleted: $SELF_PATH"
fi
