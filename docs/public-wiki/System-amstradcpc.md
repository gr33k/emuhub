# Amstrad CPC

[All systems](Systems.md) · [Core catalog](Cores.md) · [Feature meanings](Feature-Support.md)

| Item | Current record |
| --- | --- |
| System ID | `amstradcpc` |
| Availability | Registered; check client routing |
| Default / preferred starting core | [`cap32`](Core-cap32.md); saved settings and native clients can override it |
| RetroAchievements | `cap32-ra-casual`: qualified in the recorded matrix (2026-10-25) |
| Cloud saves | Server mapping: `state` / `.state`; client round trip not established by this mapping |
| Cheats | Title/core-specific; no fresh execution test in this documentation pass |
| Maximum players | Not qualified for this client/core; no supported maximum is asserted |
| Tested status | TITLE ONLY / INPUT UNQUALIFIED — Public Mac Chrome; exact core/build not recorded; Klax rendered its original GX4000/CPC title visuals and Press Fire to Start prompt. Short Space, X and Z presses did not prove a player-controlled start. Animation and score movement do not establish input; gameplay and physical gamepad remain unqualified (2026-10-07). |

[Detailed result and limits](Web-Qualification.md)

## Files and setup

Default container path: `/roms/amstradcpc`. Registered scan extensions: `.dsk`, `.sna`, `.kcr`, `.cpr`, `.tap`, `.cdt`, `.voc`, `.m3u`. These extensions are scanner metadata, not a promise that every archive or disc layout boots.

| System file | Requirement | Purpose |
| --- | --- | --- |
| None in the registry | — | Native providers may have additional requirements. |

Supply your own authorized files through [BIOS and firmware](BIOS-and-Firmware.md). Check [library formats](Library-and-Media.md) before scanning a disc or multi-file game.

## Core choices

| Core | Role | RetroAchievements | Cloud-save mapping |
| --- | --- | --- | --- |
| [`cap32`](Core-cap32.md) | Registry default | No earning lane listed in the reviewed EmuHub matrix | Server mapping: `state` / `.state`; client round trip not established by this mapping |
| [`crocods`](Core-crocods.md) | Registered alternate | No earning lane listed in the reviewed EmuHub matrix | No server target listed for this system/core |
| [`cap32-ra-casual`](Core-cap32-ra-casual.md) | Achievement lane | `cap32-ra-casual`: qualified in the recorded matrix (2026-10-25) | Server mapping: `state` / `.state`; client round trip not established by this mapping |

Achievement qualification refers to the named earning lane and its recorded date; it does not qualify all alternate cores or native clients. Cloud mappings do not prove cross-client compatibility.

## Before a long session

Select this system and core in the live Help page for controls. Confirm game-owned picture, audio, input, sustained play, save/restore and clean Exit on the client you intend to use. Test every intended player in a multiplayer title. Keep untested features marked open.
