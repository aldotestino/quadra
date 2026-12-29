#!/bin/bash
# Prints a version's part of the changelog, and how to install it.
set -euo pipefail
cd "$(dirname "$0")/.."

awk -v heading="## $1" '$0 == heading { on = 1; next } /^## / { on = 0 } on' CHANGELOG.md
cat <<'NOTES'

### Install

**Mac**, with Apple silicon. Open the `.dmg` and drag Buste Paga to Applications.

Apple hasn't checked this app, so macOS stops it the first time. Open it once,
then choose **Open Anyway** in System Settings → Privacy & Security.

**Windows** 10 or 11, on x64. Run the `-setup.exe`. Microsoft doesn't know this app
either: if Windows stops it, choose **More info**, then **Run anyway**.
NOTES
