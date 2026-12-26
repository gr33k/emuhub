# Wolfenstein 3D

[All systems](Systems.md) · [Core catalog](Cores.md) · [Feature meanings](Feature-Support.md)

| Item | Current record |
| --- | --- |
| System ID | `wolf3d` |
| Availability | Registered; check client routing |
| Default / preferred starting core | [`ecwolf`](Core-ecwolf.md); saved settings and native clients can override it |
| RetroAchievements | No earning lane listed in the reviewed EmuHub matrix |
| Cloud saves | No server target listed for this system/core |
| Cheats | Title/core-specific; no fresh execution test in this documentation pass |
| Maximum players | Not qualified for this client/core; no supported maximum is asserted |
| Tested status | START / MOVE / FIRE PASS — Public Mac Chrome; ECWolf; focused iframe keyboard; exact build not recorded; At /play/wolf3d/wolfenstein-3d, Enter selected New Game, Episode 1 and difficulty to reach Floor 1. Arrow Up visibly moved the viewpoint forward; Control animated a shot and reduced ammo from 8 to 7. This is a title-specific start/movement/fire pass; mouse pointer lock, gamepad, saves and sustained play remain pending. The wolf3d-only control-panel text correction passed 20/20 NAS focused tests but is not deployed (2026-10-07). |

[Detailed result and limits](Web-Qualification.md)

## Files and setup

Default container path: `/roms/wolf3d`. Registered scan extensions: `.wl6`, `.sod`, `.sdm`, `.wl1`, `.zip`. These extensions are scanner metadata, not a promise that every archive or disc layout boots.

| System file | Requirement | Purpose |
| --- | --- | --- |
| `ecwolf.pk3` | Required | ECWolf engine data |

Supply your own authorized files through [BIOS and firmware](BIOS-and-Firmware.md). Check [library formats](Library-and-Media.md) before scanning a disc or multi-file game.

## Core choices

| Core | Role | RetroAchievements | Cloud-save mapping |
| --- | --- | --- | --- |
| [`ecwolf`](Core-ecwolf.md) | Registry default | No earning lane listed in the reviewed EmuHub matrix | No server target listed for this system/core |

Achievement qualification refers to the named earning lane and its recorded date; it does not qualify all alternate cores or native clients. Cloud mappings do not prove cross-client compatibility.

## Before a long session

Select this system and core in the live Help page for controls. Confirm game-owned picture, audio, input, sustained play, save/restore and clean Exit on the client you intend to use. Test every intended player in a multiplayer title. Keep untested features marked open.
