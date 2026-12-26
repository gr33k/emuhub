# NEC PC-8801

[All systems](Systems.md) · [Core catalog](Cores.md) · [Feature meanings](Feature-Support.md)

| Item | Current record |
| --- | --- |
| System ID | `pc88` |
| Availability | Registered; check client routing |
| Default / preferred starting core | [`quasi88`](Core-quasi88.md); saved settings and native clients can override it |
| RetroAchievements | `quasi88-ra-casual`: qualified in the recorded matrix (2026-10-25) |
| Cloud saves | Server mapping: `state` / `.state`; client round trip not established by this mapping |
| Cheats | Title/core-specific; no fresh execution test in this documentation pass |
| Maximum players | Not qualified for this client/core; no supported maximum is asserted |
| Tested status | TITLE / ANIMATION ONLY — Public Mac Chrome; Quasi88; native Keyboard controls advertised; exact build not recorded; At /play/pc88/a-e, A.E showed its original title/credits, animated space/city sequence and score/stage/attack display. Short focused-canvas Enter/Space did not establish a player-controlled start, progression or movement; the sequence may be attract/demo mode. Only title/game-owned visuals are qualified; input, gameplay, physical gamepad, saves and sustained play remain unqualified (2026-10-07). |

[Detailed result and limits](Web-Qualification.md)

## Files and setup

Default container path: `/roms/pc88`. Registered scan extensions: `.d88`, `.t88`, `.zip`. These extensions are scanner metadata, not a promise that every archive or disc layout boots.

| System file | Requirement | Purpose |
| --- | --- | --- |
| `n88.rom` | Required | PC-8801 N88-BASIC ROM |

Supply your own authorized files through [BIOS and firmware](BIOS-and-Firmware.md). Check [library formats](Library-and-Media.md) before scanning a disc or multi-file game.

## Core choices

| Core | Role | RetroAchievements | Cloud-save mapping |
| --- | --- | --- | --- |
| [`quasi88`](Core-quasi88.md) | Registry default | No earning lane listed in the reviewed EmuHub matrix | Server mapping: `state` / `.state`; client round trip not established by this mapping |
| [`quasi88-ra-casual`](Core-quasi88-ra-casual.md) | Achievement lane | `quasi88-ra-casual`: qualified in the recorded matrix (2026-10-25) | Server mapping: `state` / `.state`; client round trip not established by this mapping |

Achievement qualification refers to the named earning lane and its recorded date; it does not qualify all alternate cores or native clients. Cloud mappings do not prove cross-client compatibility.

## Before a long session

Select this system and core in the live Help page for controls. Confirm game-owned picture, audio, input, sustained play, save/restore and clean Exit on the client you intend to use. Test every intended player in a multiplayer title. Keep untested features marked open.
