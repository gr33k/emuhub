# VIC-20

[All systems](Systems.md) · [Core catalog](Cores.md) · [Feature meanings](Feature-Support.md)

| Item | Current record |
| --- | --- |
| System ID | `vic20` |
| Availability | Registered; check client routing |
| Default / preferred starting core | [`vice_xvic`](Core-vice_xvic.md); saved settings and native clients can override it |
| RetroAchievements | No earning lane listed in the reviewed EmuHub matrix |
| Cloud saves | Server mapping: `state` / `.state`; client round trip not established by this mapping |
| Cheats | Title/core-specific; no fresh execution test in this documentation pass |
| Maximum players | Not qualified for this client/core; no supported maximum is asserted |
| Tested status | HISTORICAL START PASS / REPLAY INCONCLUSIVE — Public Mac Chrome; VICE xVIC, exact build not recorded; The September 8/9 live checkpoint records held X/Z fire starting Attack of the Mutant Camels and reaching game content in Gamepad mode. Earlier start-level response is also retained. October 7 short raw/retropad taps at the press-fire screen did not establish a new start, but this is inconclusive and does not override the held-input pass or prove a regression. Right Control then Z/B had no confirmed port switch; live xVIC Backend Core Options exposes no generic joyport selector. Full controls, physical gamepad and sustained play remain pending; no system-wide port override is justified (2026-10-07). |

[Detailed result and limits](Web-Qualification.md)

## Files and setup

Default container path: `/roms/vic20`. Registered scan extensions: `.d64`, `.prg`, `.crt`, `.zip`. These extensions are scanner metadata, not a promise that every archive or disc layout boots.

| System file | Requirement | Purpose |
| --- | --- | --- |
| None in the registry | — | Native providers may have additional requirements. |

Supply your own authorized files through [BIOS and firmware](BIOS-and-Firmware.md). Check [library formats](Library-and-Media.md) before scanning a disc or multi-file game.

## Core choices

| Core | Role | RetroAchievements | Cloud-save mapping |
| --- | --- | --- | --- |
| [`vice_xvic`](Core-vice_xvic.md) | Registry default | No earning lane listed in the reviewed EmuHub matrix | Server mapping: `state` / `.state`; client round trip not established by this mapping |

Achievement qualification refers to the named earning lane and its recorded date; it does not qualify all alternate cores or native clients. Cloud mappings do not prove cross-client compatibility.

## Before a long session

Select this system and core in the live Help page for controls. Confirm game-owned picture, audio, input, sustained play, save/restore and clean Exit on the client you intend to use. Test every intended player in a multiplayer title. Keep untested features marked open.
