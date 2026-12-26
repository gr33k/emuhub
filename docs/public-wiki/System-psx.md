# PlayStation

[All systems](Systems.md) · [Core catalog](Cores.md) · [Feature meanings](Feature-Support.md)

| Item | Current record |
| --- | --- |
| System ID | `psx` |
| Availability | Registered; check client routing |
| Default / preferred starting core | [`pcsx_rearmed`](Core-pcsx_rearmed.md); saved settings and native clients can override it |
| RetroAchievements | `beetle-psx-ra-casual`: qualified in the recorded matrix (2026-10-25) |
| Cloud saves | Server mapping: `battery` / `.srm`; client round trip not established by this mapping |
| Cheats | Title/core-specific; no fresh execution test in this documentation pass |
| Maximum players | Not qualified for this client/core; no supported maximum is asserted |
| Tested status | NOT RETESTED in this documentation pass. A registered core is not a gameplay qualification. |

## Files and setup

Default container path: `/roms/psx`. Registered scan extensions: `.chd`, `.cue`, `.bin`, `.pbp`, `.iso`. These extensions are scanner metadata, not a promise that every archive or disc layout boots.

| System file | Requirement | Purpose |
| --- | --- | --- |
| `scph5500.bin` | Required | PS1 JP BIOS |
| `scph5501.bin` | Required | PS1 US BIOS |
| `scph5502.bin` | Required | PS1 EU BIOS |
| `scph1001.bin` | Optional | PS1 v2.0 BIOS |
| `scph101.bin` | Optional | PS1 v4.4 BIOS |
| `scph7001.bin` | Optional | PS1 v4.1 BIOS |

Supply your own authorized files through [BIOS and firmware](BIOS-and-Firmware.md). Check [library formats](Library-and-Media.md) before scanning a disc or multi-file game.

## Core choices

| Core | Role | RetroAchievements | Cloud-save mapping |
| --- | --- | --- | --- |
| [`pcsx_rearmed`](Core-pcsx_rearmed.md) | Registry default | No earning lane listed in the reviewed EmuHub matrix | No server target listed for this system/core |
| [`mednafen_psx_hw`](Core-mednafen_psx_hw.md) | Registered alternate | No earning lane listed in the reviewed EmuHub matrix | Server mapping: `battery` / `.srm`; client round trip not established by this mapping |
| [`beetle-psx-ra-casual`](Core-beetle-psx-ra-casual.md) | Achievement lane | `beetle-psx-ra-casual`: qualified in the recorded matrix (2026-10-25) | Server mapping: `battery` / `.srm`; client round trip not established by this mapping |

Achievement qualification refers to the named earning lane and its recorded date; it does not qualify all alternate cores or native clients. Cloud mappings do not prove cross-client compatibility.

## Before a long session

Select this system and core in the live Help page for controls. Confirm game-owned picture, audio, input, sustained play, save/restore and clean Exit on the client you intend to use. Test every intended player in a multiplayer title. Keep untested features marked open.
