# Ishiiruka Web Core

Bundled EmuHub Emscripten build of the libretro Ishiiruka core.

- Upstream: https://github.com/libretro/Ishiiruka
- Upstream commit: `f228bde5f`
- Emscripten image: `emscripten/emsdk:4.0.15`
- RetroArch Emscripten wrapper: `Makefile.emscripten` from RetroArch source
- Output artifacts: `ishiiruka_libretro.js`, `ishiiruka_libretro.wasm`

This browser build disables native USB/HID/Vulkan integration that is not available in the web runtime. Gamepad input should still go through the browser/RetroArch input layer.
