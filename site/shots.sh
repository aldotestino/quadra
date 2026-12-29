#!/bin/bash
# Takes the site's pictures of the app, and the README's, with made-up payslips:
# site/shots/*.webp, and site/card.png. Run it after the app's look changes. Needs what the
# app needs, uv and Chrome.
#
# It opens a window of its own for each theme, with its own folder and settings, so the
# installed app and its payslips aren't touched.
set -euo pipefail
cd "$(dirname "$0")/.."

work=$(mktemp -d)
host=
cleanup() {
  [ -z "$host" ] || kill "$host" 2>/dev/null || true
  rm -rf "$work"
}
trap cleanup EXIT

export BUSTE_PAGA_DIR="$work/payslips"
export BUSTE_PAGA_SOCKET="$work/state/control.sock"
export BUSTE_PAGA_PLUGINS="$work/state/plugins"
export SHOT_REQUEST="$work/request"
mkdir -p "$work/state" "$work/home"

bun run host
bun build.ts build
bun site/demo.ts "$BUSTE_PAGA_DIR"
xcrun clang -fobjc-arc -dynamiclib -framework AppKit -framework Metal -framework QuartzCore \
  site/shots/capture.m -o "$work/capture.dylib"

app() { bun src/cli/main.ts "$@" >/dev/null; }

ask() {
  printf '%s' "$1" > "$SHOT_REQUEST.new"
  mv "$SHOT_REQUEST.new" "$SHOT_REQUEST"
  for _ in $(seq 50); do
    [ -e "$SHOT_REQUEST" ] || return 0
    sleep 0.1
  done
  echo "No answer to $1" >&2
  return 1
}

# A page as it is then, for phones, in a window of this size.
shoot() {
  sleep 1 # The last frame of what was asked for.
  ask "$work/$1.png"
  ask "$2"
  sleep 1
  ask "$work/small-$1.png"
  ask 1240x860
}

# A page as it is then, in the window as it is.
snap() {
  sleep 1
  ask "$work/$1.png"
}

for theme in light dark; do
  for hidden in false true; do
    name="$theme"
    [ "$hidden" = false ] || name="$theme-hidden"
    printf '{"theme":"%s","hideAmounts":%s}' "$theme" "$hidden" > "$work/state/settings.json"
    HOME="$work/home" DYLD_INSERT_LIBRARIES="$work/capture.dylib" \
      native/target/release/buste-paga-host run dist/app &
    host=$!
    for _ in $(seq 50); do
      [ ! -S "$BUSTE_PAGA_SOCKET" ] || break
      sleep 0.1
    done
    sleep 2
    # It doesn't always open at the same size: a window after the first can be a point taller.
    ask 1240x860
    app open --view overview
    shoot "overview-$name" 938x770
    app open 2026-05 --view changes
    shoot "changes-$name" 912x520
    app open --view lines
    shoot "lines-$name" 1240x700
    # The README shows these pages too, with their figures.
    if [ "$hidden" = false ]; then
      app open 2026-12 --view pdf
      snap "pdf-$name"
      app open --view forecast
      snap "forecast-$name"
      app open 2026-12 --view year
      snap "year-$name"
    fi
    kill "$host"
    wait "$host" 2>/dev/null || true
    host=
    rm -f "$BUSTE_PAGA_SOCKET"
  done
done

uv run --no-project --with pillow==12.3.0 python - "$work" site/shots <<'PY'
import pathlib, sys
from PIL import Image

source, target = map(pathlib.Path, sys.argv[1:])
for png in sorted(source.glob("*.png")):
    image = Image.open(png).convert("RGB")
    if png.stem.startswith("small-"):
        # Without the sidebar, and of "Voci" only the list.
        right = 605 * 2 if "lines" in png.stem else image.width - 7 * 2
        image = image.crop((233 * 2, 7 * 2, right, image.height - 8 * 2))
    image.save(target / f"{png.stem}.webp", quality=86, method=6)
PY

"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless --hide-scrollbars \
  --allow-file-access-from-files --window-size=1200,630 --screenshot="$PWD/site/card.png" \
  "file://$PWD/site/card.html" 2>/dev/null
ls -l site/shots site/card.png
