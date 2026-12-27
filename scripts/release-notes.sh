#!/bin/bash
# Prints a version's part of the changelog, and how to install it.
set -euo pipefail
cd "$(dirname "$0")/.."

awk -v heading="## $1" '$0 == heading { on = 1; next } /^## / { on = 0 } on' CHANGELOG.md
cat <<'NOTES'

### Install

For Macs with Apple silicon. Open the `.dmg` and drag Buste Paga to Applications.

Apple hasn't checked this app, so macOS stops it the first time. Open it once,
then choose **Open Anyway** in System Settings → Privacy & Security.
NOTES
