#!/bin/bash
# Builds the disk image people download: dist/Quadra-<version>-<arch>.dmg.
# Needs uv, which runs dmgbuild.
set -euo pipefail
cd "$(dirname "$0")/.."

scripts/bundle.sh
version=$(plutil -extract CFBundleShortVersionString raw "dist/bundle/Quadra.app/Contents/Info.plist")
dmg="dist/Quadra-$version-$(uname -m).dmg"
rm -f dist/*.dmg
uvx dmgbuild@2.0.0 --settings assets/dmg/settings.py "Quadra" "$dmg"

# What people get must still have a valid signature, or macOS calls it damaged.
volume=$(mktemp -d)
hdiutil attach -quiet -nobrowse -readonly -mountpoint "$volume" "$dmg"
trap 'hdiutil detach -quiet "$volume"' EXIT
codesign --verify --deep --strict "$volume/Quadra.app"
# See assets/dmg/settings.py.
[[ $(readlink "$volume/Buste Paga.app") == Quadra.app ]]
echo "Packaged $dmg"
