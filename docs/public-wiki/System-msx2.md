# MSX2

[All systems](Systems.md) · [Core catalog](Cores.md) · [Feature meanings](Feature-Support.md)

| Item | Current record |
| --- | --- |
| System ID | `msx2` |
| Availability | Registered; check client routing |
| Default / preferred starting core | [`bluemsx`](Core-bluemsx.md); saved settings and native clients can override it |
| RetroAchievements | `bluemsx-ra-casual`: qualified in the recorded matrix (2026-10-25) |
| Cloud saves | Server mapping: `state` / `.state`; client round trip not established by this mapping |
| Cheats | Title/core-specific; no fresh execution test in this documentation pass |
| Maximum players | Not qualified for this client/core; no supported maximum is asserted |
| Tested status | RAW START / GAME FRAME OBSERVED — Public Mac Chrome; keyboardMode=raw; exact core/build not recorded; The earlier msx2/1942-japan request redirected to /play/msx2/1942 and loaded 1942 (Japan). A follow-up raw-keyboard replay accepted focused Space at PUSH SPACE KEY, reached LAST 30 STAGES / READY PLAYER 1 and scrolling carrier/air-combat frames with score. Brief automated Right taps did not establish steering before game over and return to the high-score/menu sequence; later brief Space was inconclusive. Only title-specific start/frames are qualified. Held physical movement, fire, actual gamepad, saves, sustained play and alternate blueMSX/retropad mode remain pending; the brief taps do not prove a keyboard regression (2026-10-07). |

[Detailed result and limits](Web-Qualification.md)

## Files and setup

Default container path: `/roms/msx2`. Registered scan extensions: `.rom`, `.mx1`, `.mx2`, `.dsk`, `.fdi`, `.cas`, `.m3u`, `.zip`, `.7z`. These extensions are scanner metadata, not a promise that every archive or disc layout boots.

| System file | Requirement | Purpose |
| --- | --- | --- |
| `MSX2.ROM` | Required | MSX2 BIOS |
| `MSX2EXT.ROM` | Required | MSX2 Extended BIOS |

Supply your own authorized files through [BIOS and firmware](BIOS-and-Firmware.md). Check [library formats](Library-and-Media.md) before scanning a disc or multi-file game.

## Core choices

| Core | Role | RetroAchievements | Cloud-save mapping |
| --- | --- | --- | --- |
| [`bluemsx`](Core-bluemsx.md) | Registry default | No earning lane listed in the reviewed EmuHub matrix | Server mapping: `state` / `.state`; client round trip not established by this mapping |
| [`fmsx`](Core-fmsx.md) | Registered alternate | No earning lane listed in the reviewed EmuHub matrix | Server mapping: `state` / `.state`; client round trip not established by this mapping |
| [`bluemsx-ra-casual`](Core-bluemsx-ra-casual.md) | Achievement lane | `bluemsx-ra-casual`: qualified in the recorded matrix (2026-10-25) | Server mapping: `state` / `.state`; client round trip not established by this mapping |

Achievement qualification refers to the named earning lane and its recorded date; it does not qualify all alternate cores or native clients. Cloud mappings do not prove cross-client compatibility.

## Before a long session

Select this system and core in the live Help page for controls. Confirm game-owned picture, audio, input, sustained play, save/restore and clean Exit on the client you intend to use. Test every intended player in a multiplayer title. Keep untested features marked open.
