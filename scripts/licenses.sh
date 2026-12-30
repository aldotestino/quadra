#!/bin/bash
# Puts the app's license, and those of what is inside it, in a folder of the app.
set -euo pipefail
cd "$(dirname "$0")/.."

to="$1"
mkdir -p "$to"
cp LICENSE "$to/LICENSE.txt"
# Of the Bun that is inside the command. See scripts/bun-licenses.sh.
cp assets/licenses/bun.txt "$to/bun.txt"
# From there, where rustup knows which Rust to use.
system=$(cd native && rustc -vV | sed -n 's/^host: //p')
(cd native && cargo metadata --locked --format-version 1 --filter-platform "$system") |
  bun scripts/licenses.ts "$to/third-party.txt"
