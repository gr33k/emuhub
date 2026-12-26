# Quake

[All systems](Systems.md) · [Core catalog](Cores.md) · [Feature meanings](Feature-Support.md)

| Item | Current record |
| --- | --- |
| System ID | `quake` |
| Availability | Registered; check client routing |
| Default / preferred starting core | [`tyrquake`](Core-tyrquake.md); saved settings and native clients can override it |
| RetroAchievements | No earning lane listed in the reviewed EmuHub matrix |
| Cloud saves | No server target listed for this system/core |
| Cheats | Title/core-specific; no fresh execution test in this documentation pass |
| Maximum players | Not qualified for this client/core; no supported maximum is asserted |
| Tested status | KEYBOARD START / MOVE / FIRE PASS — Public Mac Chrome; dedicated Quake/TyrQuake player; keyboardMode=raw; exact build not recorded; Earlier menu/navigation/new-game evidence is retained. In the latest /play/quake/quake replay, focused Escape opened the native main menu, Enter selected Single Player/New Game, repeated W moved the viewpoint toward the center doorway and Control fired the shotgun with visible muzzle flash. This is a title-specific raw-keyboard start/move/fire pass. Physical mouse capture/release, gamepad, shaders, saves, netplay, alternate builds, normal exit and sustained play remain pending; no source or service change was made (2026-10-07). |

[Detailed result and limits](Web-Qualification.md)

## Files and setup

Default container path: `/roms/quake`. Registered scan extensions: `.pak`, `.zip`. These extensions are scanner metadata, not a promise that every archive or disc layout boots.

| System file | Requirement | Purpose |
| --- | --- | --- |
| None in the registry | — | Native providers may have additional requirements. |

Supply your own authorized files through [BIOS and firmware](BIOS-and-Firmware.md). Check [library formats](Library-and-Media.md) before scanning a disc or multi-file game.

## Core choices

| Core | Role | RetroAchievements | Cloud-save mapping |
| --- | --- | --- | --- |
| [`tyrquake`](Core-tyrquake.md) | Registry default | No earning lane listed in the reviewed EmuHub matrix | No server target listed for this system/core |

Achievement qualification refers to the named earning lane and its recorded date; it does not qualify all alternate cores or native clients. Cloud mappings do not prove cross-client compatibility.

## Before a long session

Select this system and core in the live Help page for controls. Confirm game-owned picture, audio, input, sustained play, save/restore and clean Exit on the client you intend to use. Test every intended player in a multiplayer title. Keep untested features marked open.
