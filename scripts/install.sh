#!/bin/bash
# Builds Buste Paga.app, installs it in /Applications and links the
# `buste-paga` command into ~/.local/bin.
set -euo pipefail
cd "$(dirname "$0")/.."

name="Buste Paga"
scripts/bundle.sh

osascript -e "tell application id \"ai.aldotestino.buste-paga\" to quit" >/dev/null 2>&1 || true
rm -rf "/Applications/$name.app"
# Moved, because macOS could take the widget from a second copy.
mv "dist/bundle/$name.app" "/Applications/$name.app"

mkdir -p ~/.local/bin
ln -sf "/Applications/$name.app/Contents/MacOS/buste-paga" ~/.local/bin/buste-paga
echo "Installed /Applications/$name.app and ~/.local/bin/buste-paga"
