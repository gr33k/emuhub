# ScummVM

[All systems](Systems.md) · [Core catalog](Cores.md) · [Feature meanings](Feature-Support.md)

| Item | Current record |
| --- | --- |
| System ID | `scummvm` |
| Availability | Registered; check client routing |
| Default / preferred starting core | [`scummvm`](Core-scummvm.md); saved settings and native clients can override it |
| RetroAchievements | No earning lane listed in the reviewed EmuHub matrix |
| Cloud saves | Server mapping: `native-bundle` / `.scummvmsaves`; client round trip not established by this mapping |
| Cheats | Title/core-specific; no fresh execution test in this documentation pass |
| Maximum players | Not qualified for this client/core; no supported maximum is asserted |
| Tested status | GAMEPLAY FRAME / POINTER FAILURE — Live Mac Chrome on the public frontend; Beavis and Butt-head Do U (Windows) reached cafeteria gameplay after the built-in warning; 4,598-entry staging took 8m54s. A game-area click displaced the cursor to the top instead of selecting the location. Bounded staging is live but is not a proven speed improvement. The archive-stream candidate passed 2/2 isolated tests on both Mac and NAS, preserving DOS header behavior; it and the mouse-capture UI fix remain undeployed. Sustained play, correct pointer controls and gamepad remain unqualified; the earlier variant mismatch remains open (2026-10-07). |

[Detailed result and limits](Web-Qualification.md)

## Files and setup

Default container path: `/roms/scummvm`. Registered scan extensions: `.svm`, `.zip`. These extensions are scanner metadata, not a promise that every archive or disc layout boots.

| System file | Requirement | Purpose |
| --- | --- | --- |
| None in the registry | — | Native providers may have additional requirements. |

Supply your own authorized files through [BIOS and firmware](BIOS-and-Firmware.md). Check [library formats](Library-and-Media.md) before scanning a disc or multi-file game.

## Core choices

| Core | Role | RetroAchievements | Cloud-save mapping |
| --- | --- | --- | --- |
| [`scummvm`](Core-scummvm.md) | Registry default | No earning lane listed in the reviewed EmuHub matrix | Server mapping: `native-bundle` / `.scummvmsaves`; client round trip not established by this mapping |

Achievement qualification refers to the named earning lane and its recorded date; it does not qualify all alternate cores or native clients. Cloud mappings do not prove cross-client compatibility.

## Before a long session

Select this system and core in the live Help page for controls. Confirm game-owned picture, audio, input, sustained play, save/restore and clean Exit on the client you intend to use. Test every intended player in a multiplayer title. Keep untested features marked open.
