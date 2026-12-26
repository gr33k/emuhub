# DOS

[All systems](Systems.md) · [Core catalog](Cores.md) · [Feature meanings](Feature-Support.md)

| Item | Current record |
| --- | --- |
| System ID | `dos` |
| Availability | Registered; check client routing |
| Default / preferred starting core | [`dosbox_pure`](Core-dosbox_pure.md); saved settings and native clients can override it |
| RetroAchievements | No earning lane listed in the reviewed EmuHub matrix |
| Cloud saves | No server target listed for this system/core |
| Cheats | Title/core-specific; no fresh execution test in this documentation pass |
| Maximum players | Not qualified for this client/core; no supported maximum is asserted |
| Tested status | NOT RETESTED in this documentation pass. A registered core is not a gameplay qualification. |

## Files and setup

Default container path: `/roms/dos`. Registered scan extensions: `.zip`, `.dosz`, `.exe`, `.com`, `.bat`. These extensions are scanner metadata, not a promise that every archive or disc layout boots.

| System file | Requirement | Purpose |
| --- | --- | --- |
| `MT32_CONTROL.ROM` | Optional | Roland MT-32 Control ROM |
| `MT32_PCM.ROM` | Optional | Roland MT-32 PCM ROM |
| `ULTRASND.zip` | Optional | Gravis Ultrasound support pack (ULTRASND directory zip) |

Supply your own authorized files through [BIOS and firmware](BIOS-and-Firmware.md). Check [library formats](Library-and-Media.md) before scanning a disc or multi-file game.

## Core choices

| Core | Role | RetroAchievements | Cloud-save mapping |
| --- | --- | --- | --- |
| [`dosbox_pure`](Core-dosbox_pure.md) | Registry default | No earning lane listed in the reviewed EmuHub matrix | No server target listed for this system/core |
| [`dosbox_core`](Core-dosbox_core.md) | Registered alternate | No earning lane listed in the reviewed EmuHub matrix | No server target listed for this system/core |

Achievement qualification refers to the named earning lane and its recorded date; it does not qualify all alternate cores or native clients. Cloud mappings do not prove cross-client compatibility.

## Before a long session

Select this system and core in the live Help page for controls. Confirm game-owned picture, audio, input, sustained play, save/restore and clean Exit on the client you intend to use. Test every intended player in a multiplayer title. Keep untested features marked open.
