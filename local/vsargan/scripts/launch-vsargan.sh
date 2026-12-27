#!/usr/bin/env bash
set -euo pipefail

# Launches an isolated, fully customized VSArgan VSCodium instance
# with the Neon #000000 theme, vsargan-sync extension, and 1 GiB settings.

ROOT_DIR="/home/mates/Projekty/vsargan"
DATA_DIR="${VSARGAN_DATA_DIR:-$HOME/.config/vsargan-ide}"
EXT_DIR="${VSARGAN_EXT_DIR:-$HOME/.local/share/vsargan-ide/extensions}"
WORKSPACE_FILE="$ROOT_DIR/branding/vsargan.code-workspace"

mkdir -p "$DATA_DIR/User" "$EXT_DIR" "$ROOT_DIR/workspace"

# Seed settings/keybindings once (preserve user tweaks afterwards)
if [[ ! -f "$DATA_DIR/User/settings.json" ]]; then
  cp "$ROOT_DIR/branding/settings.json" "$DATA_DIR/User/settings.json"
fi
if [[ ! -f "$DATA_DIR/User/keybindings.json" ]]; then
  cp "$ROOT_DIR/branding/keybindings.json" "$DATA_DIR/User/keybindings.json"
fi

# Symlink custom extension into VSArgan's isolated extensions directory
ln -sfn "$ROOT_DIR/extension" "$EXT_DIR/vsargan.vsargan-sync-1.0.0"

if command -v codium >/dev/null 2>&1; then
  BIN="codium"
elif command -v code >/dev/null 2>&1; then
  BIN="code"
else
  echo "ERROR: Neither 'codium' nor 'code' found in PATH." >&2
  exit 1
fi

if [[ $# -gt 0 ]]; then
  exec "$BIN" --user-data-dir "$DATA_DIR" --extensions-dir "$EXT_DIR" "$@"
else
  exec "$BIN" --user-data-dir "$DATA_DIR" --extensions-dir "$EXT_DIR" "$WORKSPACE_FILE"
fi
