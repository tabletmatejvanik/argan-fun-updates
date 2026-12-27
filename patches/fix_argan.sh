#!/usr/bin/env bash
set -euo pipefail

ARGAN_ROOT="${ARGAN_ROOT:-/projekty/argan}"
NEW_FX_VER="20261224fx"

echo "=========================================="
echo "  argan.fun — FIX SCRIPT"
echo "  Root: $ARGAN_ROOT"
echo "=========================================="

if [ ! -d "$ARGAN_ROOT" ]; then
    echo "CHYBA: Adresář $ARGAN_ROOT neexistuje."
    read -r -p "Stiskni Enter..." || true
    exit 1
fi

# 1. Najdi nové soubory (v dev/stable/, beta/stable/, stable/stable/ nebo ~/argan-update)
SRC_EDU=""
SRC_FX=""
for d in \
    "$ARGAN_ROOT/frontend/dev/stable" \
    "$ARGAN_ROOT/frontend/beta/stable" \
    "$ARGAN_ROOT/frontend/stable/stable" \
    "$HOME/argan-update/frontend/dev" \
    "/tmp/argan-update/frontend/dev"
do
    [ -z "$SRC_EDU" ] && [ -f "$d/edu.html" ] && SRC_EDU="$d/edu.html"
    [ -z "$SRC_FX" ] && [ -f "$d/js/argan-ui-fx.js" ] && SRC_FX="$d/js/argan-ui-fx.js"
done

echo "SRC_EDU=${SRC_EDU:-NENALEZENO}"
echo "SRC_FX=${SRC_FX:-NENALEZENO}"

# 2. Nakopíruj do dev, beta, stable (se zálohou .bak)
for ch in dev beta stable; do
    ch_dir="$ARGAN_ROOT/frontend/$ch"
    [ -d "$ch_dir" ] || continue

    if [ -n "$SRC_EDU" ] && [ "$(realpath "$SRC_EDU")" != "$(realpath "$ch_dir/edu.html" 2>/dev/null || echo '')" ]; then
        [ -f "$ch_dir/edu.html" ] && cp -f "$ch_dir/edu.html" "$ch_dir/edu.html.bak"
        cp -f "$SRC_EDU" "$ch_dir/edu.html"
        echo "OK: edu.html -> $ch"
    fi

    if [ -n "$SRC_FX" ] && [ "$(realpath "$SRC_FX")" != "$(realpath "$ch_dir/js/argan-ui-fx.js" 2>/dev/null || echo '')" ]; then
        mkdir -p "$ch_dir/js"
        [ -f "$ch_dir/js/argan-ui-fx.js" ] && cp -f "$ch_dir/js/argan-ui-fx.js" "$ch_dir/js/argan-ui-fx.js.bak"
        cp -f "$SRC_FX" "$ch_dir/js/argan-ui-fx.js"
        echo "OK: argan-ui-fx.js -> $ch"
    fi
done

# 3. Pojistka: patchni js/argan-ui-fx.js (pokud by ještě obsahoval dev-only guard), bump ?v=, a patchni backend/app.py
ARGAN_ROOT="$ARGAN_ROOT" NEW_FX_VER="$NEW_FX_VER" python3 - <<'PY'
import os, re, shutil, py_compile

ROOT = os.environ["ARGAN_ROOT"]
NEW_FX_VER = os.environ["NEW_FX_VER"]

for ch in ("dev", "beta", "stable"):
    ch_dir = os.path.join(ROOT, "frontend", ch)
    fx_path = os.path.join(ch_dir, "js", "argan-ui-fx.js")
    if os.path.exists(fx_path):
        src = open(fx_path, encoding="utf-8").read()
        orig = src
        guard = "        if (getUrlChannel() !== 'dev') return;\n"
        if guard in src:
            src = src.replace(guard, "")
        old_b = "        textSpan.textContent = cfg.banner_text;"
        new_b = "        textSpan.textContent = getUrlChannel() === 'dev' ? cfg.banner_text : String(cfg.banner_text).replace(/\\s*\\(DEV\\)/gi, '');"
        if old_b in src:
            src = src.replace(old_b, new_b)
        if src != orig:
            open(fx_path, "w", encoding="utf-8").write(src)
            print(f"OK: patchnut {fx_path} (eventy zapnuty pro {ch})")
        else:
            print(f"OK: {fx_path} již má eventy povoleny")

    if os.path.isdir(ch_dir):
        bumped = 0
        for name in os.listdir(ch_dir):
            if not name.endswith(".html"):
                continue
            hp = os.path.join(ch_dir, name)
            txt = open(hp, encoding="utf-8").read()
            new_txt, n = re.subn(
                r"(js/argan-ui-fx\.js\?v=)[^\x22\x27>]+",
                lambda m: m.group(1) + NEW_FX_VER,
                txt,
            )
            if n > 0 and new_txt != txt:
                open(hp, "w", encoding="utf-8").write(new_txt)
                bumped += n
        if bumped:
            print(f"OK: cache-bust argan-ui-fx.js?v={NEW_FX_VER} ({ch}: {bumped}x)")

app_py = os.path.join(ROOT, "backend", "app.py")
if os.path.exists(app_py):
    src = open(app_py, encoding="utf-8").read()
    old_block = '''            if status == "reveal":
                num_opts = len(q_obj.get("options", []))
                counts = [0] * max(4, num_opts)
                text_answers_summary = []
                slider_values_summary = []
                cursor.execute("""
                    SELECT p.nickname, a.option_index, a.answer_json, a.points
                    FROM kahoot_answers a
                    LEFT JOIN kahoot_players p ON p.id = a.player_id
                    WHERE a.session_id = ? AND a.question_index = ?
                """, (sess["id"], q_idx))
                for ar in cursor.fetchall():
                    ans_meta = {}
                    if ar["answer_json"]:
                        try:
                            ans_meta = json.loads(ar["answer_json"])
                        except Exception:
                            ans_meta = {}
                    if q_type == "type_answer":
                        t_ans = str(ans_meta.get("text_answer", "")).strip()
                        if t_ans:
                            text_answers_summary.append(t_ans)
                    elif q_type == "slider":
                        if "slider_value" in ans_meta:
                            slider_values_summary.append({
                                "nickname": ar["nickname"] or "-",
                                "value": ans_meta["slider_value"],
                                "zone": ans_meta.get("zone", "miss"),
                                "points": ar["points"] or 0
                            })
                    elif q_type == "multi" and isinstance(ans_meta.get("option_indices"), list):
                        for oi in ans_meta["option_indices"]:
                            if isinstance(oi, int) and 0 <= oi < len(counts):
                                counts[oi] += 1
                    else:
                        oi = ar["option_index"]
                        if 0 <= oi < len(counts):
                            counts[oi] += 1
                q_payload["option_counts"] = counts[:num_opts] if num_opts else counts
                if q_type == "type_answer":
                    q_payload["text_answers_summary"] = text_answers_summary
                if q_type == "slider":
                    q_payload["slider_values_summary"] = slider_values_summary'''

    new_block = '''            if (status == "reveal") or (is_host and status == "question"):
                num_opts = len(q_obj.get("options", []))
                counts = [0] * max(4, num_opts)
                option_voters = [[] for _ in range(max(4, num_opts))]
                text_answers_summary = []
                text_answers_detailed = []
                slider_values_summary = []
                cursor.execute("""
                    SELECT p.nickname, COALESCE(u.username, '') AS account_name,
                           a.option_index, a.answer_json, a.is_correct, a.points
                    FROM kahoot_answers a
                    LEFT JOIN kahoot_players p ON p.id = a.player_id
                    LEFT JOIN users u ON u.id = p.user_id
                    WHERE a.session_id = ? AND a.question_index = ?
                """, (sess["id"], q_idx))
                for ar in cursor.fetchall():
                    voter = {"nickname": ar["nickname"] or "-", "account_name": ar["account_name"] or ""}
                    ans_meta = {}
                    if ar["answer_json"]:
                        try:
                            ans_meta = json.loads(ar["answer_json"])
                        except Exception:
                            ans_meta = {}
                    if q_type == "type_answer":
                        t_ans = str(ans_meta.get("text_answer", "")).strip()
                        if t_ans:
                            text_answers_summary.append(t_ans)
                            text_answers_detailed.append({
                                **voter,
                                "text_answer": t_ans,
                                "is_correct": bool(ar["is_correct"])
                            })
                    elif q_type == "slider":
                        if "slider_value" in ans_meta:
                            slider_values_summary.append({
                                "nickname": voter["nickname"],
                                "value": ans_meta["slider_value"],
                                "zone": ans_meta.get("zone", "miss"),
                                "points": ar["points"] or 0
                            })
                    elif q_type == "multi" and isinstance(ans_meta.get("option_indices"), list):
                        for oi in ans_meta["option_indices"]:
                            if isinstance(oi, int) and 0 <= oi < len(counts):
                                counts[oi] += 1
                                if is_host:
                                    option_voters[oi].append(voter)
                    else:
                        oi = ar["option_index"]
                        if 0 <= oi < len(counts):
                            counts[oi] += 1
                            if is_host:
                                option_voters[oi].append(voter)
                q_payload["option_counts"] = counts[:num_opts] if num_opts else counts
                if is_host:
                    q_payload["option_voters"] = option_voters[:num_opts] if num_opts else option_voters
                if q_type == "type_answer":
                    q_payload["text_answers_summary"] = text_answers_summary
                    if is_host:
                        q_payload["text_answers_detailed"] = text_answers_detailed
                if q_type == "slider":
                    q_payload["slider_values_summary"] = slider_values_summary'''

    if "option_voters = [[] for _ in range(max(4, num_opts))]" in src:
        print(f"OK: {app_py} již obsahuje option_voters")
    elif src.count(old_block) == 1:
        shutil.copy2(app_py, app_py + ".bak")
        open(app_py, "w", encoding="utf-8").write(src.replace(old_block, new_block, 1))
        py_compile.compile(app_py, doraise=True)
        print(f"OK: patchnut a ověřen {app_py}")
    else:
        print(f"WARN: nenalezen blok v {app_py} (nalezeno {src.count(old_block)}x)")
PY

# 4. Úklid přebytečných souborů z webrootu
rm -rf "$ARGAN_ROOT/frontend/dev/stable" \
       "$ARGAN_ROOT/frontend/beta/stable" \
       "$ARGAN_ROOT/frontend/stable/stable" \
       "$ARGAN_ROOT/frontend/dev/README.md" \
       "$ARGAN_ROOT/frontend/beta/README.md" \
       "$ARGAN_ROOT/frontend/stable/README.md" \
       "$ARGAN_ROOT/frontend/dev/apply_update.py" \
       "$ARGAN_ROOT/frontend/beta/apply_update.py" \
       "$ARGAN_ROOT/frontend/stable/apply_update.py"
echo "OK: webroot uklizen"

# 5. Reload Gunicorn
if pkill -HUP -f gunicorn 2>/dev/null; then
    echo "OK: Gunicorn reloaded (SIGHUP)"
else
    echo "INFO: Gunicorn nebyl nalezen (reloadni ručně pokud je potřeba)"
fi

echo ""
echo "Aktuální velikosti souborů:"
ls -lh "$ARGAN_ROOT/frontend/dev/edu.html" \
       "$ARGAN_ROOT/frontend/beta/edu.html" \
       "$ARGAN_ROOT/frontend/stable/edu.html" \
       "$ARGAN_ROOT/frontend/dev/js/argan-ui-fx.js" \
       "$ARGAN_ROOT/frontend/beta/js/argan-ui-fx.js" \
       "$ARGAN_ROOT/frontend/stable/js/argan-ui-fx.js"

echo ""
echo "=========================================="
echo "  HOTOVO!"
echo "=========================================="
read -r -p "Stiskni Enter pro zavření..." || true
