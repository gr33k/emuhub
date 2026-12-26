# PlayStation 2

[All systems](Systems.md) · [Core catalog](Cores.md) · [Feature meanings](Feature-Support.md)

| Item | Current record |
| --- | --- |
| System ID | `ps2` |
| Availability | Beta; check client routing |
| Default / preferred starting core | [`play`](Core-play.md); saved settings and native clients can override it |
| RetroAchievements | `ps2-standalone`: standalone_gap in the recorded matrix (2026-10-25) |
| Cloud saves | Server mapping: `memory-card` / `.ps2`; client round trip not established by this mapping |
| Cheats | Title/core-specific; no fresh execution test in this documentation pass |
| Maximum players | Not qualified for this client/core; no supported maximum is asserted |
| Tested status | PARTIAL — Windows PCSX2 cloud saves; Memory-card integration has focused test evidence, but a physical two-client save round trip remains open. The browser registry default is a different core (2026-10-07). |

## Files and setup

Default container path: `/roms/ps2`. Registered scan extensions: `.iso`, `.chd`, `.cso`, `.isz`, `.cue`, `.elf`. These extensions are scanner metadata, not a promise that every archive or disc layout boots.

| System file | Requirement | Purpose |
| --- | --- | --- |
| `scph39001.bin` | Required | PS2 SCPH-39001 US BIOS (ARMSX2/PCSX2) |

Supply your own authorized files through [BIOS and firmware](BIOS-and-Firmware.md). Check [library formats](Library-and-Media.md) before scanning a disc or multi-file game.

## Core choices

| Core | Role | RetroAchievements | Cloud-save mapping |
| --- | --- | --- | --- |
| [`play`](Core-play.md) | Registry default | No earning lane listed in the reviewed EmuHub matrix | Server mapping: `memory-card` / `.ps2`; client round trip not established by this mapping |
| [`ps2-standalone`](Core-ps2-standalone.md) | Achievement lane | `ps2-standalone`: standalone_gap in the recorded matrix (2026-10-25) | No server target listed for this system/core |

Achievement qualification refers to the named earning lane and its recorded date; it does not qualify all alternate cores or native clients. Cloud mappings do not prove cross-client compatibility.

## Before a long session

Select this system and core in the live Help page for controls. Confirm game-owned picture, audio, input, sustained play, save/restore and clean Exit on the client you intend to use. Test every intended player in a multiplayer title. Keep untested features marked open.
