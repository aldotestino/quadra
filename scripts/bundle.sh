#!/bin/bash
# Builds dist/bundle/Quadra.app, with the `quadra` command inside it.
set -euo pipefail
cd "$(dirname "$0")/.."

name="Quadra"
app="dist/bundle/$name.app"

(cd native && cargo build --release)
bun build.ts bundle
# Not beside the app's own program: `Quadra` and `quadra` are one file there.
mkdir -p "$app/Contents/Helpers"
# A plain disk image, made before the command was added. See dmg.sh.
rm -f "dist/$name.dmg"
# Without the part of Bun that sends its authors a report when Bun crashes: the privacy page
# says that the command sends none. Bun's documentation doesn't have this option, so the build
# stops if another Bun leaves that part in: it is what reads this variable.
#
# And without Bun's habit of taking a `.env` and a `bunfig.toml` from the folder where the
# command is started, which an assistant starts in whichever project is open: the second one
# can name a script to run.
bun build --compile --minify --trim-without=CrashReport \
  --no-compile-autoload-dotenv --no-compile-autoload-bunfig \
  --outfile "$app/Contents/Helpers/quadra" src/cli/main.ts
if grep -aq BUN_ENABLE_CRASH_REPORTING "$app/Contents/Helpers/quadra"; then
  echo "The command would send Bun's crash reports." >&2
  exit 1
fi
# Where the command was before the app's new name: terminals, assistants and Raycast know it.
ln -s ../Helpers/quadra "$app/Contents/MacOS/buste-paga"
plutil -insert NSDocumentsFolderUsageDescription \
  -string "Quadra legge le buste paga nella cartella Documenti." "$app/Contents/Info.plist"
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

scripts/licenses.sh "$app/Contents/Resources/licenses"

# From the inside out: `--deep` would drop the widget's entitlements, and without its
# sandbox macOS ignores it.
codesign --force --sign - "$app/Contents/Frameworks/libreload.dylib"
codesign --force --sign - "$app/Contents/Helpers/quadra"
codesign --force --sign - --entitlements native/widget/Widget.entitlements "$widget"
codesign --force --sign - "$app"
codesign --verify --deep --strict "$app"
