#!/usr/bin/env bash
set -euo pipefail

# Server-side installer for VSArgan Sync (run directly on argan.fun host).
# Does NOT touch /etc/nginx, Nextcloud, or argan.db.

ARGAN_ROOT="${ARGAN_ROOT:-/projekty/argan}"
INSTALL_DIR="${INSTALL_DIR:-/opt/vsargan}"
PORT="${PORT:-8787}"
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"

echo "=== VSArgan Server Setup ==="
echo "ARGAN_ROOT : $ARGAN_ROOT"
echo "INSTALL_DIR: $INSTALL_DIR"
echo "PORT       : $PORT"
echo "UPLOAD CAP : 1 GiB (1073741824 B)"

if [[ ! -d "$ARGAN_ROOT" ]]; then
  echo "ERROR: $ARGAN_ROOT does not exist on this host." >&2
  exit 1
fi

mkdir -p "$INSTALL_DIR"
cp "$SCRIPT_DIR/vsargan_sync_server.py" "$INSTALL_DIR/vsargan_sync_server.py"
chmod 755 "$INSTALL_DIR/vsargan_sync_server.py"
python3 -m py_compile "$INSTALL_DIR/vsargan_sync_server.py"

TOK_FILE="$INSTALL_DIR/vsargan_sync.key"
if [[ ! -f "$TOK_FILE" ]]; then
  python3 -c 'import secrets; print("vsargan_" + secrets.token_urlsafe(32))' > "$TOK_FILE"
  chmod 600 "$TOK_FILE"
  echo "Generated secret token at $TOK_FILE (mode 0600 — keep private!)."
else
  echo "Existing token preserved at $TOK_FILE."
fi

echo ""
echo "Next steps (manual, safe):"
echo "  1) Start via Docker Compose: cd $SCRIPT_DIR && docker compose up -d --build"
echo "     OR via systemd: copy vsargan-sync.service.example -> /etc/systemd/system/vsargan-sync.service"
echo "  2) Optionally merge server/nginx-vsargan.conf.example into your nginx vhost (1024M limit)."
echo "  3) On your local PC run: vsargan config init --sync-url https://vs.argan.fun --token <contents of $TOK_FILE>"
