#!/bin/bash
# Builds what people download for Windows: dist/Quadra-<version>-x64-setup.exe. It runs
# on Windows, in Git's shell, and needs Inno Setup 6.
set -euo pipefail
cd "$(dirname "$0")/.."

app="dist/bundle/Quadra"

scripts/pdfium.sh
# Optimizing the app and its libraries as one takes minutes on Windows, for each build.
(cd native && CARGO_PROFILE_RELEASE_LTO=false cargo build --release)
bun build.ts bundle
# In a folder of its own: `Quadra.exe` and `quadra.exe` are one file to Windows.
mkdir -p "$app/bin"
bun build --compile --minify --windows-icon=assets/icon.ico \
  --outfile "$app/bin/quadra.exe" src/cli/main.ts
# The command's name before the app's new one.
printf '@"%%~dp0quadra.exe" %%*\r\n' > "$app/bin/buste-paga.cmd"
cp native/target/pdfium/bin/pdfium.dll "$app/"
# For its notifications, which don't take the icon inside the app.
cp assets/icon.png "$app/"
scripts/licenses.sh "$app/licenses"
mkdir -p "$app/licenses/pdfium"
cp -r native/target/pdfium/LICENSE native/target/pdfium/licenses/. "$app/licenses/pdfium/"

rm -f dist/*-setup.exe
VERSION=$(bun -p 'require("./package.json").version')
export VERSION
"${ISCC:-/c/Program Files (x86)/Inno Setup 6/ISCC.exe}" scripts/installer.iss
echo "Packaged dist/Quadra-$VERSION-x64-setup.exe"
