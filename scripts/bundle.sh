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

# The widget, and what asks macOS to draw it again. They need macOS 14, the rest doesn't.
widget="$app/Contents/PlugIns/BustePagaWidget.appex"
version=$(plutil -extract CFBundleShortVersionString raw "$app/Contents/Info.plist")
swift=(xcrun swiftc -O -swift-version 5 -parse-as-library -target arm64-apple-macosx14.0)
mkdir -p "$widget/Contents/MacOS" "$app/Contents/Frameworks"
cp native/widget/Info.plist "$widget/Contents/Info.plist"
plutil -insert CFBundleShortVersionString -string "$version" "$widget/Contents/Info.plist"
plutil -insert CFBundleVersion -string "$version" "$widget/Contents/Info.plist"
"${swift[@]}" -application-extension -Xlinker -e -Xlinker _NSExtensionMain \
  native/widget/GlanceView.swift native/widget/Widget.swift -o "$widget/Contents/MacOS/BustePagaWidget"
"${swift[@]}" -emit-library native/widget/Reload.swift -o "$app/Contents/Frameworks/libreload.dylib"

# From the inside out: `--deep` would drop the widget's entitlements, and without its
# sandbox macOS ignores it.
codesign --force --sign - "$app/Contents/Frameworks/libreload.dylib"
codesign --force --sign - "$app/Contents/MacOS/buste-paga"
codesign --force --sign - --entitlements native/widget/Widget.entitlements "$widget"
codesign --force --sign - "$app"
codesign --verify --deep --strict "$app"
