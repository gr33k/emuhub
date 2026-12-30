#!/bin/sh
# Optional release input. Run from an EmuHub source checkout before docker build.
# Source, patches and notices: https://thec0de.com/libretro-cores/1.22.2/same-cdi-mpeg-5c1e80d/BUILD.txt
set -eu
file=same_cdi-legacy-wasm.data
dest=server/$file
sha=40e8fcc29c3c47bdee93695c59a90aa74cc97c3fbd33ea17d3c97c74e029d318
test -f server/cdi-cartridge.js
check(){ printf '%s  %s\n' "$sha" "$1" | sha256sum -c -; }
if [ -e "$dest" ]; then
  check "$dest"
  exit
fi
tmp=$(mktemp server/.cdi-build.XXXXXXXX)
trap 'rm -f "$tmp"' EXIT
curl --fail --silent --show-error --max-time 90 "https://thec0de.com/libretro-cores/1.22.2/same-cdi-mpeg-5c1e80d/$file" -o "$tmp"
check "$tmp"
chmod 644 "$tmp"
ln "$tmp" "$dest"
