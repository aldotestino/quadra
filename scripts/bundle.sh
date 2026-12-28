#!/bin/bash
# Builds dist/bundle/Buste Paga.app, with the `buste-paga` command inside it.
set -euo pipefail
cd "$(dirname "$0")/.."

name="Buste Paga"
app="dist/bundle/$name.app"

(cd native && cargo build --release)
bun build.ts bundle
# A plain disk image, made before the command was added. See dmg.sh.
rm -f "dist/$name.dmg"
bun build --compile --minify --outfile "$app/Contents/MacOS/buste-paga" src/cli/main.ts
plutil -insert NSDocumentsFolderUsageDescription \
  -string "Buste Paga legge le buste paga nella cartella Documenti." "$app/Contents/Info.plist"
# macOS writes its own menu items and dialogs in this language.
plutil -replace CFBundleDevelopmentRegion -string it "$app/Contents/Info.plist"
plutil -replace CFBundleLocalizations -json '["it"]' "$app/Contents/Info.plist"
codesign --force --deep --sign - "$app"
