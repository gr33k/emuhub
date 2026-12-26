# Nintendo 3DS

[All systems](Systems.md) · [Core catalog](Cores.md) · [Feature meanings](Feature-Support.md)

| Item | Current record |
| --- | --- |
| System ID | `3ds` |
| Availability | Beta; check client routing |
| Default / preferred starting core | [`azahar`](Core-azahar.md); saved settings and native clients can override it |
| RetroAchievements | No earning lane listed in the reviewed EmuHub matrix |
| Cloud saves | Server mapping: `native-bundle` / `.3dssave`; client round trip not established by this mapping |
| Cheats | Title/core-specific; no fresh execution test in this documentation pass |
| Maximum players | Not qualified for this client/core; no supported maximum is asserted |
| Tested status | BETA / PARTIAL — Azahar browser; public Chrome plus isolated CIA check; The format overlay is live; Harvest Moon status/content and its Mac Chrome title passed after restart. Earlier New Game/character-selection evidence remains limited. Sega 3D Classics .3ds (256 MiB) returned ready/CCI and public Mac Chrome showed Sega/M2 startup, save-data initialization, Professor Asobin and animated Power Drift PRESS BUTTON. This is a second cartridge/title-frame pass only: X/Enter/Z and a lower-screen click did not prove selection; gameplay, touch, audio, save restore and sustained play remain pending. Larger ROMs are not qualified. Brunswick single-content CIA reached title/touch only; The inspected Mario & Luigi - Superstar Saga (U).cia is GBA Virtual Console content rejected by Azahar, explaining the prior conversion black frame; it is not an unresolved ordinary 3DS game. A bounded detector/admin-message/UI candidate detected the real sample and passed 10/10 3DS tests but is not deployed; live status still offers Prepare. No automatic embedded GBA-ROM extraction is provided. CXI/APP/3DSX handling is deployed with 9/9 targeted tests, Vite build and container syntax checks passed, but no CXI/APP/3DSX game-owned browser frames are qualified; DspDump.3dsx is structurally ready only. A separate ELF/AXF source candidate validates 32-bit little-endian ARM headers, serves read-only and preserves extensions; 11/11 focused tests passed locally and on NAS, but it is not deployed and no real sample or Chrome gameplay has been tested. Compressed/archive qualification is unchanged (2026-10-07). |

[Detailed result and limits](Nintendo-3DS.md)

## Files and setup

Default container path: `/roms/3ds`. Registered scan extensions: `.3ds`, `.cci`, `.cia`, `.cxi`, `.3dsx`, `.app`. These extensions are scanner metadata, not a promise that every archive or disc layout boots.

| System file | Requirement | Purpose |
| --- | --- | --- |
| None in the registry | — | Native providers may have additional requirements. |

Supply your own authorized files through [BIOS and firmware](BIOS-and-Firmware.md). Check [library formats](Library-and-Media.md) before scanning a disc or multi-file game.

## Core choices

| Core | Role | RetroAchievements | Cloud-save mapping |
| --- | --- | --- | --- |
| [`azahar`](Core-azahar.md) | Registry default | No earning lane listed in the reviewed EmuHub matrix | Server mapping: `native-bundle` / `.3dssave`; client round trip not established by this mapping |

Achievement qualification refers to the named earning lane and its recorded date; it does not qualify all alternate cores or native clients. Cloud mappings do not prove cross-client compatibility.

## Before a long session

Select this system and core in the live Help page for controls. Confirm game-owned picture, audio, input, sustained play, save/restore and clean Exit on the client you intend to use. Test every intended player in a multiplayer title. Keep untested features marked open.
