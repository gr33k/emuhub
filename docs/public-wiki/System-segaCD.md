# Sega CD

[All systems](Systems.md) · [Core catalog](Cores.md) · [Feature meanings](Feature-Support.md)

| Item | Current record |
| --- | --- |
| System ID | `segaCD` |
| Availability | Registered; check client routing |
| Default / preferred starting core | [`picodrive`](Core-picodrive.md); saved settings and native clients can override it |
| RetroAchievements | `genesis-plus-gx-ra-casual`: qualified in the recorded matrix (2026-10-25) |
| Cloud saves | Server mapping: `battery` / `.srm`; client round trip not established by this mapping |
| Cheats | Title/core-specific; no fresh execution test in this documentation pass |
| Maximum players | Not qualified for this client/core; no supported maximum is asserted |
| Tested status | NOT RETESTED in this documentation pass. A registered core is not a gameplay qualification. |

## Files and setup

Default container path: `/roms/segaCD`. Registered scan extensions: `.chd`, `.cue`, `.bin`, `.iso`, `.zip`, `.7z`, `.ccd`, `.toc`, `.m3u`. These extensions are scanner metadata, not a promise that every archive or disc layout boots.

| System file | Requirement | Purpose |
| --- | --- | --- |
| `bios_CD_E.bin` | Required | MegaCD EU BIOS |
| `bios_CD_U.bin` | Required | SegaCD US BIOS |
| `bios_CD_J.bin` | Required | MegaCD JP BIOS |

Supply your own authorized files through [BIOS and firmware](BIOS-and-Firmware.md). Check [library formats](Library-and-Media.md) before scanning a disc or multi-file game.

## Core choices

| Core | Role | RetroAchievements | Cloud-save mapping |
| --- | --- | --- | --- |
| [`picodrive`](Core-picodrive.md) | Registry default | No earning lane listed in the reviewed EmuHub matrix | Server mapping: `battery` / `.srm`; client round trip not established by this mapping |
| [`genesis_plus_gx`](Core-genesis_plus_gx.md) | Registered alternate | No earning lane listed in the reviewed EmuHub matrix | No server target listed for this system/core |
| [`genesis_plus_gx_wide`](Core-genesis_plus_gx_wide.md) | Registered alternate | No earning lane listed in the reviewed EmuHub matrix | No server target listed for this system/core |
| [`clownmdemu`](Core-clownmdemu.md) | Registered alternate | No earning lane listed in the reviewed EmuHub matrix | No server target listed for this system/core |
| [`genesis-plus-gx-ra-casual`](Core-genesis-plus-gx-ra-casual.md) | Achievement lane | `genesis-plus-gx-ra-casual`: qualified in the recorded matrix (2026-10-25) | Server mapping: `battery` / `.srm`; client round trip not established by this mapping |

Achievement qualification refers to the named earning lane and its recorded date; it does not qualify all alternate cores or native clients. Cloud mappings do not prove cross-client compatibility.

## Before a long session

Select this system and core in the live Help page for controls. Confirm game-owned picture, audio, input, sustained play, save/restore and clean Exit on the client you intend to use. Test every intended player in a multiplayer title. Keep untested features marked open.
