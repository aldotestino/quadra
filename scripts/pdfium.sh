#!/bin/bash
# Downloads PDFium, which reads the PDFs on Windows, into native/target/pdfium. Its tests
# need it too. A Mac has a reader of its own.
set -euo pipefail
cd "$(dirname "$0")/.."

version=8244
sha256=10b05c6add7e0cdc5d675321b794215356c3ec48bff410c673d62a83538b798b
to=native/target/pdfium

if [[ $(cat "$to/version" 2>/dev/null) == "$version" ]]; then exit; fi
rm -rf "$to"
mkdir -p "$to"
curl --fail --silent --show-error --location --retry 3 --output "$to/pdfium.tgz" \
  "https://github.com/bblanchon/pdfium-binaries/releases/download/chromium%2F$version/pdfium-win-x64.tgz"
echo "$sha256  $to/pdfium.tgz" | sha256sum --check --quiet
tar -xzf "$to/pdfium.tgz" -C "$to" bin/pdfium.dll LICENSE licenses
rm "$to/pdfium.tgz"
echo "$version" > "$to/version"
