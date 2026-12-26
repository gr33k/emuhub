# DOOM

[All systems](Systems.md) · [Core catalog](Cores.md) · [Feature meanings](Feature-Support.md)

| Item | Current record |
| --- | --- |
| System ID | `doom` |
| Availability | Registered; check client routing |
| Default / preferred starting core | [`prboom`](Core-prboom.md); saved settings and native clients can override it |
| RetroAchievements | No earning lane listed in the reviewed EmuHub matrix |
| Cloud saves | No server target listed for this system/core |
| Cheats | Title/core-specific; no fresh execution test in this documentation pass |
| Maximum players | Not qualified for this client/core; no supported maximum is asserted |
| Tested status | RAW INPUT PENDING / HISTORICAL PARTIAL — Public Mac Chrome; PrBoom; latest DOOM v1.9 raw versus retropad replay; exact build not recorded; Earlier active-gameplay and Enter/Up scene-response evidence is retained. In the latest /play/doom/doom-v1-9 replay, title/demo rendered but focused raw-mode Enter/Escape did not open the menu; after restart, retropad-mode Enter opened New Game. Raw mode was restored before close. The Doom-only device-selection candidate passed 2/2 NAS source-contract tests but is not deployed or browser-qualified. Raw menu/movement/fire and retropad regression checks remain pending, along with physical gamepad, pointer, saves, normal exit and sustained play (2026-10-07). |

[Detailed result and limits](Web-Qualification.md)

## Files and setup

Default container path: `/roms/doom`. Registered scan extensions: `.wad`. These extensions are scanner metadata, not a promise that every archive or disc layout boots.

| System file | Requirement | Purpose |
| --- | --- | --- |
| `prboom.wad` | Required | PrBoom system WAD |

Supply your own authorized files through [BIOS and firmware](BIOS-and-Firmware.md). Check [library formats](Library-and-Media.md) before scanning a disc or multi-file game.

## Core choices

| Core | Role | RetroAchievements | Cloud-save mapping |
| --- | --- | --- | --- |
| [`prboom`](Core-prboom.md) | Registry default | No earning lane listed in the reviewed EmuHub matrix | No server target listed for this system/core |

Achievement qualification refers to the named earning lane and its recorded date; it does not qualify all alternate cores or native clients. Cloud mappings do not prove cross-client compatibility.

## Before a long session

Select this system and core in the live Help page for controls. Confirm game-owned picture, audio, input, sustained play, save/restore and clean Exit on the client you intend to use. Test every intended player in a multiplayer title. Keep untested features marked open.
