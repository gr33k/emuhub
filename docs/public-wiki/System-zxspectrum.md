# ZX Spectrum

[All systems](Systems.md) · [Core catalog](Cores.md) · [Feature meanings](Feature-Support.md)

| Item | Current record |
| --- | --- |
| System ID | `zxspectrum` |
| Availability | Registered; check client routing |
| Default / preferred starting core | [`fuse`](Core-fuse.md); saved settings and native clients can override it |
| RetroAchievements | No earning lane listed in the reviewed EmuHub matrix |
| Cloud saves | Server mapping: `state` / `.state`; client round trip not established by this mapping |
| Cheats | Title/core-specific; no fresh execution test in this documentation pass |
| Maximum players | Not qualified for this client/core; no supported maximum is asserted |
| Tested status | LIVE LAUNCH FAILURE — Public Mac Chrome; exact core/build not recorded; Útok bílé myšky repeatedly reaches download 100% and outer loader 80%, then NETWORK ERROR. An accented filename is rejected in Content-Disposition. The ASCII fallback and UTF-8 filename source fix passed the combined 4/4 header and ScummVM/DOS tests on Mac and NAS; its image is built but not deployed. Live launch, gameplay and controls remain unqualified (2026-10-07). |

[Detailed result and limits](Web-Qualification.md)

## Files and setup

Default container path: `/roms/zxspectrum`. Registered scan extensions: `.tzx`, `.tap`, `.z80`, `.rzx`, `.scl`, `.trd`. These extensions are scanner metadata, not a promise that every archive or disc layout boots.

| System file | Requirement | Purpose |
| --- | --- | --- |
| `fuse/128p-0.rom` | Optional | Pentagon 128K ROM 0 |
| `fuse/128p-1.rom` | Optional | Pentagon 128K ROM 1 |
| `fuse/trdos.rom` | Optional | Pentagon TR-DOS ROM |
| `fuse/gluck.rom` | Optional | Pentagon 512K Gluck ROM |
| `fuse/256s-0.rom` | Optional | Scorpion 256K ROM 0 |
| `fuse/256s-1.rom` | Optional | Scorpion 256K ROM 1 |
| `fuse/256s-2.rom` | Optional | Scorpion 256K ROM 2 |
| `fuse/256s-3.rom` | Optional | Scorpion 256K ROM 3 |

Supply your own authorized files through [BIOS and firmware](BIOS-and-Firmware.md). Check [library formats](Library-and-Media.md) before scanning a disc or multi-file game.

## Core choices

| Core | Role | RetroAchievements | Cloud-save mapping |
| --- | --- | --- | --- |
| [`fuse`](Core-fuse.md) | Registry default | No earning lane listed in the reviewed EmuHub matrix | Server mapping: `state` / `.state`; client round trip not established by this mapping |

Achievement qualification refers to the named earning lane and its recorded date; it does not qualify all alternate cores or native clients. Cloud mappings do not prove cross-client compatibility.

## Before a long session

Select this system and core in the live Help page for controls. Confirm game-owned picture, audio, input, sustained play, save/restore and clean Exit on the client you intend to use. Test every intended player in a multiplayer title. Keep untested features marked open.
