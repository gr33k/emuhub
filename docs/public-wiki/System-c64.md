# Commodore 64

[All systems](Systems.md) · [Core catalog](Cores.md) · [Feature meanings](Feature-Support.md)

| Item | Current record |
| --- | --- |
| System ID | `c64` |
| Availability | Registered; check client routing |
| Default / preferred starting core | [`vice_x64sc`](Core-vice_x64sc.md); saved settings and native clients can override it |
| RetroAchievements | No earning lane listed in the reviewed EmuHub matrix |
| Cloud saves | Server mapping: `state` / `.state`; client round trip not established by this mapping |
| Cheats | Title/core-specific; no fresh execution test in this documentation pass |
| Maximum players | Not qualified for this client/core; no supported maximum is asserted |
| Tested status | TITLE ONLY / UNQUALIFIED — Mac Chrome on the public frontend; exact core build not recorded; 1942 reached its game-owned title/trainer screen. Gameplay movement/fire and physical gamepad were not proven; this is not a full game/control pass. Separately, 1943 on VICE x64sc auto-booted to 1943 ONE YEAR AFTER / USE JOYSTICK. Brief Z/X at joystick port 2 and X at port 1 did not establish start; port 2 was restored and verified. This adds auto-boot/title evidence only, not movement/fire or gameplay. The 1942 core/build was not recorded (2026-10-07). |

[Detailed result and limits](Web-Qualification.md)

## Files and setup

Default container path: `/roms/c64`. Registered scan extensions: `.d64`, `.t64`, `.prg`, `.crt`, `.zip`. These extensions are scanner metadata, not a promise that every archive or disc layout boots.

| System file | Requirement | Purpose |
| --- | --- | --- |
| None in the registry | — | Native providers may have additional requirements. |

Supply your own authorized files through [BIOS and firmware](BIOS-and-Firmware.md). Check [library formats](Library-and-Media.md) before scanning a disc or multi-file game.

## Core choices

| Core | Role | RetroAchievements | Cloud-save mapping |
| --- | --- | --- | --- |
| [`vice_x64sc`](Core-vice_x64sc.md) | Registry default | No earning lane listed in the reviewed EmuHub matrix | Server mapping: `state` / `.state`; client round trip not established by this mapping |
| [`vice_x64`](Core-vice_x64.md) | Registered alternate | No earning lane listed in the reviewed EmuHub matrix | No server target listed for this system/core |
| [`vice_xscpu64`](Core-vice_xscpu64.md) | Registered alternate | No earning lane listed in the reviewed EmuHub matrix | No server target listed for this system/core |

Achievement qualification refers to the named earning lane and its recorded date; it does not qualify all alternate cores or native clients. Cloud mappings do not prove cross-client compatibility.

## Before a long session

Select this system and core in the live Help page for controls. Confirm game-owned picture, audio, input, sustained play, save/restore and clean Exit on the client you intend to use. Test every intended player in a multiplayer title. Keep untested features marked open.
