#!/bin/bash
# Builds the disk image people download: dist/Buste-Paga-<version>-<arch>.dmg.
# Needs uv, which runs dmgbuild.
set -euo pipefail
cd "$(dirname "$0")/.."

scripts/bundle.sh
version=$(plutil -extract CFBundleShortVersionString raw "dist/bundle/Buste Paga.app/Contents/Info.plist")
dmg="dist/Buste-Paga-$version-$(uname -m).dmg"
rm -f dist/*.dmg
uvx dmgbuild@2.0.0 --settings assets/dmg/settings.py "Buste Paga" "$dmg"

# What people get must still have a valid signature, or macOS calls it damaged.
volume=$(mktemp -d)
hdiutil attach -quiet -nobrowse -readonly -mountpoint "$volume" "$dmg"
trap 'hdiutil detach -quiet "$volume"' EXIT
codesign --verify --deep --strict "$volume/Buste Paga.app"
echo "Packaged $dmg"
