#!/usr/bin/env bash
# Run from a verified source kit root, inside emscripten/emsdk:3.1.74.
set -euo pipefail
base=$PWD
pure=sources/EmulatorJS_dosbox-pure-ef363f86d7ce7ff632064d969b891be2932dd767.tar.gz
ra=sources/EmulatorJS_RetroArch-97f2cfa65d01d57406e4ce9459242c8ada7c7e3b.tar.gz
echo "faef89a57d44475714a9823e72f1879295f4d3fed5259efd83eac694f9acf271  $pure" | sha256sum -c
echo "ed4e303ba30450a62cf4d35d7c8b1ca69fc17844b03e8e9fc43e6990b7af9439  $ra" | sha256sum -c
mkdir red-alert
cd red-alert
mkdir pure-ejs retroarch package
tar xzf "$base/$pure" --strip-components=1 --no-same-owner -C pure-ejs
tar xzf "$base/$ra" --strip-components=1 --no-same-owner -C retroarch
cp "$base"/recipes/red-alert/{core,build}.json package/
cp pure-ejs/LICENSE package/license.txt
if [[ ${1:-} == --prepare-only ]]; then exit 0; fi
emmake make -C pure-ejs platform=emscripten AR=emar BUILD=RELEASEDBG -j2
cp pure-ejs/dosbox_pure_libretro_emscripten.bc retroarch/libretro_emscripten.bc
emmake make -C retroarch -f Makefile.emulatorjs \
  CC=emcc CXX="em++ -fexceptions" LD="em++ -fexceptions" \
  HAVE_7ZIP=1 HAVE_CHD=1 HAVE_THREADS=1 PTHREAD_POOL_SIZE=4 ASYNC=1 \
  HAVE_OPENGLES3=0 STACK_SIZE=4194304 INITIAL_HEAP=134217728 HAVE_AL=0 HAVE_RWEBAUDIO=1 \
  LIGHT_DEBUG=0 LTO=0 TARGET=dosbox_pure_libretro.js -j2
cp retroarch/dosbox_pure_libretro.{js,wasm} package/
if [[ -s retroarch/dosbox_pure_libretro.worker.js ]]; then
  cp retroarch/dosbox_pure_libretro.worker.js package/
fi
sha256sum package/dosbox_pure_libretro.{js,wasm}
# With 7z installed: from package/, run
# 7z a -t7z -mx=2 -mmt=1 ../release-dosbox_pure-thread-legacy-wasm.data *
