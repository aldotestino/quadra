#!/bin/bash
# Writes assets/licenses/bun.txt again, for the version of Bun that builds the command:
# `scripts/bun-licenses.sh`. It has Bun's own page about licenses and, after it, the texts of
# the projects that the page names. It needs GitHub's command, signed in, and says which
# ones publish no text: the page still names their license.
set -euo pipefail
cd "$(dirname "$0")/.."

out=assets/licenses/bun.txt
version=$(bun --version)
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
get() { curl --fail --silent --location --retry 3 "$1"; }
line=$(printf '=%.0s' {1..80})
add() { # a name, and its text in $work/text
  [[ -s "$work/text" ]] || { echo "No license found for $1" >&2; return 0; }
  # Many have the same text: it's written once, under all their names.
  local key
  key=$(shasum "$work/text" | cut -d' ' -f1)
  mkdir -p "$work/all"
  [[ -e "$work/all/$key" ]] || cp "$work/text" "$work/all/$key"
  echo "$1" >> "$work/all/$key.names"
}

get "https://raw.githubusercontent.com/oven-sh/bun/bun-v$version/LICENSE.md" > "$work/page"

# JavaScriptCore's and WebCore's, which are under the LGPL.
webkit=https://raw.githubusercontent.com/WebKit/WebKit/main/Source
for file in JavaScriptCore/COPYING.LIB WebCore/LICENSE-APPLE WebCore/LICENSE-LGPL-2 WebCore/LICENSE-LGPL-2.1; do
  get "$webkit/$file" > "$work/text"
  add "WebKit, $file"
done
get https://raw.githubusercontent.com/google/boringssl/main/LICENSE > "$work/text"
add boringssl
# These have it where the ways below don't look.
get https://raw.githubusercontent.com/h2o/picohttpparser/master/picohttpparser.c > "$work/whole"
sed '/\*\//q' "$work/whole" > "$work/text"
add h2o/picohttpparser
get https://unpkg.com/acorn/LICENSE > "$work/text"
add acornjs/acorn
get https://raw.githubusercontent.com/juliangruber/constants-browserify/HEAD/LICENSE.md > "$work/text"
add "constants-browserify (npm)"

# The files that the page links to: a project can have more than the one that GitHub shows.
for path in $(grep -oE 'https://github\.com/[^ )]+/blob/[^ )#]+' "$work/page" | grep -iE '/(licen[sc]e|copying)[^/]*$' | cut -d/ -f4- | sort -u); do
  get "https://raw.githubusercontent.com/${path/\/blob\///}" > "$work/text" || : > "$work/text"
  add "${path/\/blob\//: }"
done

for name in $(grep -oE 'https://github\.com/[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+' "$work/page" | cut -d/ -f4,5 | sort -fu); do
  case $name in oven-sh/[Ww]eb[Kk]it | h2o/picohttpparser | acornjs/acorn) continue ;; esac
  gh api "repos/$name/license" --jq .content 2>/dev/null | base64 -d > "$work/text" || : > "$work/text"
  add "$name"
done
for name in $(grep -oE 'https://npmjs\.com/package/[@A-Za-z0-9_./-]+' "$work/page" | sed 's|.*/package/||' | sort -u); do
  if [[ $name == constants-browserify ]]; then continue; fi
  file=$(get "https://unpkg.com/$name/?meta" | jq -r '[.files[].path | select(test("^/(licen[sc]e|copying)[^/]*$"; "i"))][0] // empty') || file=
  : > "$work/text"
  if [[ -n $file ]]; then get "https://unpkg.com/$name$file" > "$work/text"; fi
  add "$name (npm)"
done

{
  cat <<NOTE
The \`quadra\` command has Bun $version inside it. This is what Bun says of its licenses, and
then the texts of the projects that it names.

Part of Bun is under the LGPL. To use the command with a changed one, build Bun as it says here,
and then the command with it, from Quadra's source: \`bun build --compile src/cli/main.ts\`.
<https://github.com/aldotestino/quadra>

$line

NOTE
  cat "$work/page"
  for names in "$work"/all/*.names; do
    printf '\n%s\n%s\n%s\n\n' "$line" "$(paste -sd, "$names" | sed 's/,/, /g')" "$line"
    cat "${names%.names}"
  done
} > "$out"
echo "$(cat "$work"/all/*.names | wc -l | tr -d ' ') licenses in $out"
