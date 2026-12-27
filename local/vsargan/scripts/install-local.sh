#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="/home/mates/Projekty/vsargan"
DATA_DIR="${VSARGAN_DATA_DIR:-$HOME/.config/vsargan-ide}"
EXT_DIR="${VSARGAN_EXT_DIR:-$HOME/.local/share/vsargan-ide/extensions}"

chmod +x "$ROOT_DIR/cli/vsargan_cli.py" \
         "$ROOT_DIR/cli/vsargan" \
         "$ROOT_DIR/server/vsargan_sync_server.py" \
         "$ROOT_DIR/server/install-server.sh" \
         "$ROOT_DIR/scripts/launch-vsargan.sh" \
         "$ROOT_DIR/scripts/install-local.sh"

# Install CLI symlink on PATH
mkdir -p "$HOME/.local/bin"
ln -sfn "$ROOT_DIR/cli/vsargan" "$HOME/.local/bin/vsargan"

# Prepare isolated VSArgan VSCodium profile
mkdir -p "$DATA_DIR/User" "$EXT_DIR" "$ROOT_DIR/workspace"
cp -n "$ROOT_DIR/branding/settings.json" "$DATA_DIR/User/settings.json" || true
cp -n "$ROOT_DIR/branding/keybindings.json" "$DATA_DIR/User/keybindings.json" || true
ln -sfn "$ROOT_DIR/extension" "$EXT_DIR/vsargan.vsargan-sync-1.0.0"

# Install desktop shortcut
mkdir -p "$HOME/.local/share/applications"
cp "$ROOT_DIR/branding/vsargan.desktop" "$HOME/.local/share/applications/vsargan.desktop"

echo "VSArgan local install complete!"
echo "  CLI      : $(command -v vsargan || echo "$HOME/.local/bin/vsargan")"
echo "  Launcher : $ROOT_DIR/scripts/launch-vsargan.sh"
echo "  Desktop  : $HOME/.local/share/applications/vsargan.desktop"
echo "  Profile  : $DATA_DIR"
echo "  Extension: $EXT_DIR/vsargan.vsargan-sync-1.0.0"
