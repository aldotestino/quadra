#!/bin/bash
# Builds Quadra.app, installs it in /Applications and links the
# `quadra` command into ~/.local/bin.
set -euo pipefail
cd "$(dirname "$0")/.."

name="Quadra"
scripts/bundle.sh

osascript -e "tell application id \"ai.aldotestino.buste-paga\" to quit" >/dev/null 2>&1 || true
rm -rf "/Applications/$name.app"
# The app before its new name, for the assistants and links that know where it was.
old="/Applications/Buste Paga.app"
if [ -e "$old" ] || [ -L "$old" ]; then
  rm -rf "$old"
  ln -s "$name.app" "$old"
  chflags -h hidden "$old"
fi
# Moved, because macOS could take the widget from a second copy.
mv "dist/bundle/$name.app" "/Applications/$name.app"

mkdir -p ~/.local/bin
ln -sf "/Applications/$name.app/Contents/Helpers/quadra" ~/.local/bin/quadra
echo "Installed /Applications/$name.app and ~/.local/bin/quadra"
