#!/bin/bash
# Builds Buste Paga.app with the `buste-paga` command inside it, installs it
# in /Applications and links the command into ~/.local/bin.
set -euo pipefail
cd "$(dirname "$0")/.."

name="Buste Paga"
app="dist/bundle/$name.app"

(cd native && cargo build --release)
bun build.ts bundle
# The disk image was made before the command was added.
rm -f "dist/$name.dmg"
bun build --compile --minify --outfile "$app/Contents/MacOS/buste-paga" src/cli/main.ts
plutil -insert NSDocumentsFolderUsageDescription \
  -string "Buste Paga legge le buste paga nella cartella Documenti." "$app/Contents/Info.plist"
codesign --force --deep --sign - "$app"

osascript -e "tell application id \"ai.aldotestino.buste-paga\" to quit" >/dev/null 2>&1 || true
rm -rf "/Applications/$name.app"
ditto "$app" "/Applications/$name.app"

mkdir -p ~/.local/bin
ln -sf "/Applications/$name.app/Contents/MacOS/buste-paga" ~/.local/bin/buste-paga
echo "Installed /Applications/$name.app and ~/.local/bin/buste-paga"
