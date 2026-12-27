#!/bin/sh
# usage: doas ./install.sh
set -e
d=$(dirname "$0")
install -m 755 "$d/argan-fun" /usr/local/bin/argan-fun
install -m 644 "$d/argan-fun.desktop" /usr/local/share/applications/argan-fun.desktop
echo "Installed. Run: argan-fun"
