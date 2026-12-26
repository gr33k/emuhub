# Nintendo 3DS beta

The registered core is `azahar`. This is active beta work, and a registry entry or successfully installed provider does not establish a working end-to-end launch.

The deployed scanner lists `.3ds`, `.cci`, `.cia`, `.cxi`, `.3dsx` and `.app`. These formats have different purposes. In particular, a CIA is an installable package; renaming it to a cartridge-image extension does not convert it. Use only the format and installation path supported by your exact client/provider build.

Supply your own authorized game and required system data. Keep title content, firmware, keys and account data out of public reports. The browser registry does not enumerate BIOS filenames for 3DS; that is not a promise that every provider needs no additional setup.

## Format and game evidence — October 7, 2026

| Format / case | Observed result | Status |
| --- | --- | --- |
| Existing `.3ds` / `.cci` route | After the format overlay restart, Harvest Moon public status/content passed and Mac Chrome rendered its title; earlier New Game/character selection with X confirmation remains recorded | Limited live pass; not sustained gameplay |
| Sega 3D Classics `.3ds` — 256 MiB | Live status returned ready/CCI; public Mac Chrome painted Sega/M2 startup, save-data initialization, Professor Asobin and animated Power Drift PRESS BUTTON | Second cartridge/title-owned-frame pass only; collection selection and gameplay remain pending |
| Bounded single-content `.cia` | An isolated Brunswick CIA reached its own title and touch prompt | Limited isolated pass; not a general CIA or sustained-play pass |
| Inspected Mario & Luigi - Superstar Saga (U).cia | Package marker identifies GBA Virtual Console content explicitly rejected by Azahar; this explains the prior CIA-to-CCI black frame | Unsupported in this core; detector/admin-message/UI correction is source-only and not deployed |
| Standalone `.cxi` / `.app` NCCH and `.3dsx` | Format handling is deployed; 9/9 targeted NAS tests, Vite build and syntax checks in both service images passed | Live implementation; no game-owned browser frames qualified |
| DspDump `.3dsx` utility | The live helper reports structurally ready | Structural check only; not a playable-homebrew pass |
| `.elf` / `.axf` homebrew | Source candidate scans and validates 32-bit little-endian ARM ELF, serves read-only and preserves the extension; 11/11 focused tests passed | Not deployed; no real sample, browser frame or gameplay tested |
| `.z3dsx`, `.zcci`, `.zcxi` | No qualified EmuHub launch path in this checkpoint | Unsupported / unqualified |
| Multi-content or install-only CIA | Needs a separate installation flow or explicit rejection | Unsupported / unqualified |
| Split archives and arbitrary archive layouts | No qualified bounded extraction path | Unsupported / unqualified |

The live handler requires complete NCCH data for standalone `.cxi` / `.app`; arbitrary nested `.app` components are not treated as separate games. `.3dsx` is checked and served using its true extension. The currently deployed admin interface still uses older CIA-oriented wording for some preparation rows.

A CIA is not a direct libretro launch format. The bounded single-content preparation path does not establish support for every CIA package. Upstream advertised formats, scanner extensions, source tests and deployed game behavior are separate claims.

## GBA Virtual Console packages are a different case

The inspected Mario & Luigi - Superstar Saga CIA contains an ExeFS `.code` tail with `.CAA` and version 1. [Azahar’s NCCH loader](https://github.com/azahar-emu/azahar/blob/master/src/core/loader/ncch.cpp) recognizes that marker and returns `ErrorGbaTitle`; its [libretro frontend](https://github.com/azahar-emu/azahar/blob/master/src/citra_libretro/citra_libretro.cpp) reports GBA Virtual Console content as unsupported. This identifies the inspected package, not every release sharing a game title. Structurally wrapping it as CCI cannot make it a supported 3DS game.

A bounded source detector now recognizes the marker in decrypted CIA/CXI/APP packages and supplies an unsupported state/message instead of Prepare. It detected the actual sample; detector and existing conversion tests passed **10/10**. **This detector, admin state and UI correction are not deployed:** the live interface still offers Prepare. Compressed `.code` variants may evade early detection and remain unqualified. This change preserves originals and does not automatically extract an embedded GBA ROM.

## ELF/AXF homebrew: source-only checkpoint

The source candidate scans `.elf`/`.axf` at the library root or one folder deep and validates a bounded 52-byte header for 32-bit little-endian ARM ELF. It serves the original file read-only, bypasses the 3DS decryptor and keeps the original extension in the browser player. Wrong-machine rejection and no-output creation are covered by the **11/11 focused tests passed locally and on the NAS**.

**This candidate is not deployed or runtime-qualified.** No actual ELF/AXF homebrew sample was available in the inspected library, so Chrome game-owned frames, input, saves and sustained play remain untested. Passing header/source tests does not establish playable homebrew. Compressed Azahar formats and archive routes are unchanged and remain unsupported/unqualified.

## Sega 3D Classics: exact test limits

The tested cartridge was **268,435,456 bytes (256 MiB)**. Quick X/Enter/Z presses and a lower-screen click did not establish a selection. The observed save-data initialization screen is not proof of a successful save restore. Collection-menu operation, gameplay, actual touch mapping, audio, physical controls and sustained play remain pending. An optional Azahar report JSON request returned 404 but did not prevent these observed frames.

On the 8 GB test Mac, reported free memory fell from 39% to about 26–27% during the run and recovered to 56% after closing the test tab. This is a single-run resource observation, not a memory requirement or performance guarantee. Larger ROMs remain unqualified; the existing 512 MiB browser guard is unchanged.

## What still needs testing

Browser and native clients remain separate lanes. Larger games beyond the current 512 MiB browser guard, more cartridge/encryption variants, sustained gameplay, touch/audio, physical gamepads, save/cloud restore, shaders, cheats, achievements and clean Exit remain open. A native provider executable or a passing build does not close these checks.

See the [web qualification matrix](Web-Qualification.md) for the shared controls and computer-system checks.

Test game-owned picture on both screens, audio, controls, sustained play, saves and Exit before calling a title supported. See [3DS catalog record](System-3ds.md) and [Windows beta](Windows-Desktop.md).
