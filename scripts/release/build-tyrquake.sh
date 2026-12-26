#!/usr/bin/env bash
set -euo pipefail
# Run inside the pinned Emscripten image in an isolated source directory.
export EMCC_CORES=2
echo '44b834fbfb50cca229209b8dbe1f96b258f19a49f5df23b80970b716371d856a4adf525edb4c6e0e645b180ea949cb90f5365a1d896160f297f56794dd888659  zlib.tar.gz' | sha512sum -c
ports=/emsdk/upstream/emscripten/cache/ports/zlib
mkdir -p "$ports"
tar xfz zlib.tar.gz -C "$ports"
echo 'https://github.com/madler/zlib/archive/refs/tags/v1.2.13.tar.gz' > "$ports/.emscripten_url"
make -C tyrquake -j2 platform=emscripten CC=emcc CXX='em++ -r' AR=emar GIT_VERSION=423a217d7ef0
cp tyrquake/tyrquake_libretro_emscripten.bc ra/libretro_emscripten.o
cd ra
make -j2 -f Makefile.emscripten libretro=libretro_emscripten.o LIBRETRO=tyrquake CC=emcc CXX=em++ LD=em++ GIT_VERSION=b71be7efd2 \
  'CFLAGS=-O3 -Wno-error=implicit-function-declaration -Wno-error=incompatible-function-pointer-types -Ideps -Ideps/stb -I. -Ilibretro-common/include -std=gnu99 -sUSE_ZLIB=1' \
  'LDFLAGS=-O2 -sSTACK_SIZE=5242880 -sSTACK_OVERFLOW_CHECK=2 -sINITIAL_MEMORY=134217728 -sALLOW_MEMORY_GROWTH=1 -sEXIT_RUNTIME=1 -sFULL_ES2=1 -sEXPORTED_RUNTIME_METHODS=callMain,UTF8ToString -sEXPORTED_FUNCTIONS=_main,_malloc,_free,_cmd_savefiles,_cmd_save_state,_cmd_load_state,_cmd_take_screenshot --js-library emscripten/library_rwebaudio.js --js-library emscripten/library_rwebcam.js --js-library emscripten/library_errno_codes.js'
sha256sum tyrquake_libretro.{js,wasm}
