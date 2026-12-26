# Arcade (MAME)

[All systems](Systems.md) · [Core catalog](Cores.md) · [Feature meanings](Feature-Support.md)

| Item | Current record |
| --- | --- |
| System ID | `arcade` |
| Availability | Registered; check client routing |
| Default / preferred starting core | [`mame2003_plus`](Core-mame2003_plus.md); saved settings and native clients can override it |
| RetroAchievements | `fbneo`: qualified in the recorded matrix (2026-10-25) |
| Cloud saves | Server mapping: `state` / `.state`; client round trip not established by this mapping |
| Cheats | Title/core-specific; no fresh execution test in this documentation pass |
| Maximum players | Not qualified for this client/core; no supported maximum is asserted |
| Tested status | NOT RETESTED in this documentation pass. A registered core is not a gameplay qualification. |

## Files and setup

Default container path: `/roms/arcade`. Registered scan extensions: `.zip`. These extensions are scanner metadata, not a promise that every archive or disc layout boots.

| System file | Requirement | Purpose |
| --- | --- | --- |
| None in the registry | — | Native providers may have additional requirements. |

Supply your own authorized files through [BIOS and firmware](BIOS-and-Firmware.md). Check [library formats](Library-and-Media.md) before scanning a disc or multi-file game.

## Core choices

| Core | Role | RetroAchievements | Cloud-save mapping |
| --- | --- | --- | --- |
| [`mame2003_plus`](Core-mame2003_plus.md) | Registry default | No earning lane listed in the reviewed EmuHub matrix | Server mapping: `state` / `.state`; client round trip not established by this mapping |
| [`mame2003`](Core-mame2003.md) | Registered alternate | No earning lane listed in the reviewed EmuHub matrix | Server mapping: `state` / `.state`; client round trip not established by this mapping |
| [`fbneo`](Core-fbneo.md) | Registered alternate | `fbneo`: qualified in the recorded matrix (2026-10-25) | Server mapping: `state` / `.state`; client round trip not established by this mapping |
| [`fbalpha2012`](Core-fbalpha2012.md) | Registered alternate | No earning lane listed in the reviewed EmuHub matrix | Server mapping: `state` / `.state`; client round trip not established by this mapping |
| [`fbalpha2012_neogeo`](Core-fbalpha2012_neogeo.md) | Registered alternate | No earning lane listed in the reviewed EmuHub matrix | Server mapping: `state` / `.state`; client round trip not established by this mapping |
| [`fbalpha2012_cps1`](Core-fbalpha2012_cps1.md) | Registered alternate | No earning lane listed in the reviewed EmuHub matrix | Server mapping: `state` / `.state`; client round trip not established by this mapping |
| [`fbalpha2012_cps2`](Core-fbalpha2012_cps2.md) | Registered alternate | No earning lane listed in the reviewed EmuHub matrix | Server mapping: `state` / `.state`; client round trip not established by this mapping |
| [`mame2000`](Core-mame2000.md) | Registered alternate | No earning lane listed in the reviewed EmuHub matrix | Server mapping: `state` / `.state`; client round trip not established by this mapping |

Achievement qualification refers to the named earning lane and its recorded date; it does not qualify all alternate cores or native clients. Cloud mappings do not prove cross-client compatibility.

## Before a long session

Select this system and core in the live Help page for controls. Confirm game-owned picture, audio, input, sustained play, save/restore and clean Exit on the client you intend to use. Test every intended player in a multiplayer title. Keep untested features marked open.
