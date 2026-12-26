# Atari Jaguar

[All systems](Systems.md) · [Core catalog](Cores.md) · [Feature meanings](Feature-Support.md)

| Item | Current record |
| --- | --- |
| System ID | `jaguar` |
| Availability | Registered; check client routing |
| Default / preferred starting core | [`virtualjaguar`](Core-virtualjaguar.md); saved settings and native clients can override it |
| RetroAchievements | `virtualjaguar-ra-casual`: qualified in the recorded matrix (2026-10-25) |
| Cloud saves | Server mapping: `battery` / `.srm`; client round trip not established by this mapping |
| Cheats | Title/core-specific; no fresh execution test in this documentation pass |
| Maximum players | Not qualified for this client/core; no supported maximum is asserted |
| Tested status | NOT RETESTED in this documentation pass. A registered core is not a gameplay qualification. |

## Files and setup

Default container path: `/roms/jaguar`. Registered scan extensions: `.j64`, `.jag`, `.zip`. These extensions are scanner metadata, not a promise that every archive or disc layout boots.

| System file | Requirement | Purpose |
| --- | --- | --- |
| `[BIOS] Atari Jaguar (World).j64` | Optional | Atari Jaguar BIOS (optional) |

Supply your own authorized files through [BIOS and firmware](BIOS-and-Firmware.md). Check [library formats](Library-and-Media.md) before scanning a disc or multi-file game.

## Core choices

| Core | Role | RetroAchievements | Cloud-save mapping |
| --- | --- | --- | --- |
| [`virtualjaguar`](Core-virtualjaguar.md) | Registry default | No earning lane listed in the reviewed EmuHub matrix | Server mapping: `battery` / `.srm`; client round trip not established by this mapping |
| [`virtualjaguar-ra-casual`](Core-virtualjaguar-ra-casual.md) | Achievement lane | `virtualjaguar-ra-casual`: qualified in the recorded matrix (2026-10-25) | Server mapping: `battery` / `.srm`; client round trip not established by this mapping |

Achievement qualification refers to the named earning lane and its recorded date; it does not qualify all alternate cores or native clients. Cloud mappings do not prove cross-client compatibility.

## Before a long session

Select this system and core in the live Help page for controls. Confirm game-owned picture, audio, input, sustained play, save/restore and clean Exit on the client you intend to use. Test every intended player in a multiplayer title. Keep untested features marked open.
