# Nintendo DS

[All systems](Systems.md) · [Core catalog](Cores.md) · [Feature meanings](Feature-Support.md)

| Item | Current record |
| --- | --- |
| System ID | `nds` |
| Availability | Registered; check client routing |
| Default / preferred starting core | [`melonds`](Core-melonds.md); saved settings and native clients can override it |
| RetroAchievements | `melonds`: qualified in the recorded matrix (2026-10-25) |
| Cloud saves | Server mapping: `battery` / `.sav`; client round trip not established by this mapping |
| Cheats | Title/core-specific; no fresh execution test in this documentation pass |
| Maximum players | Not qualified for this client/core; no supported maximum is asserted |
| Tested status | NOT RETESTED in this documentation pass. A registered core is not a gameplay qualification. |

## Files and setup

Default container path: `/roms/nds`. Registered scan extensions: `.nds`, `.zip`. These extensions are scanner metadata, not a promise that every archive or disc layout boots.

| System file | Requirement | Purpose |
| --- | --- | --- |
| `bios7.bin` | Required | NDS ARM7 BIOS |
| `bios9.bin` | Required | NDS ARM9 BIOS |
| `firmware.bin` | Required | NDS Firmware |

Supply your own authorized files through [BIOS and firmware](BIOS-and-Firmware.md). Check [library formats](Library-and-Media.md) before scanning a disc or multi-file game.

## Core choices

| Core | Role | RetroAchievements | Cloud-save mapping |
| --- | --- | --- | --- |
| [`melonds`](Core-melonds.md) | Registry default | `melonds`: qualified in the recorded matrix (2026-10-25) | Server mapping: `battery` / `.sav`; client round trip not established by this mapping |
| [`desmume2015`](Core-desmume2015.md) | Registered alternate | No earning lane listed in the reviewed EmuHub matrix | No server target listed for this system/core |
| [`desmume`](Core-desmume.md) | Registered alternate | No earning lane listed in the reviewed EmuHub matrix | No server target listed for this system/core |

Achievement qualification refers to the named earning lane and its recorded date; it does not qualify all alternate cores or native clients. Cloud mappings do not prove cross-client compatibility.

## Before a long session

Select this system and core in the live Help page for controls. Confirm game-owned picture, audio, input, sustained play, save/restore and clean Exit on the client you intend to use. Test every intended player in a multiplayer title. Keep untested features marked open.
