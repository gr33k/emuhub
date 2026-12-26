# MSX

[All systems](Systems.md) · [Core catalog](Cores.md) · [Feature meanings](Feature-Support.md)

| Item | Current record |
| --- | --- |
| System ID | `msx` |
| Availability | Registered; check client routing |
| Default / preferred starting core | [`bluemsx`](Core-bluemsx.md); saved settings and native clients can override it |
| RetroAchievements | `bluemsx-ra-casual`: qualified in the recorded matrix (2026-10-25) |
| Cloud saves | Server mapping: `state` / `.state`; client round trip not established by this mapping |
| Cheats | Title/core-specific; no fresh execution test in this documentation pass |
| Maximum players | Not qualified for this client/core; no supported maximum is asserted |
| Tested status | FIELD OBSERVED / MAPPED INPUT ISSUE — Public Mac Chrome; latest 10-Yard Fight replay uses blueMSX; earlier exact core and current build not recorded; Earlier public Enter one-player start and field evidence is retained. Public 10-Yard Fight Gamepad/retropad X opened blueMSX virtual keyboard instead of advertised B/fire. Disabling only the generic bridge still opened that keyboard in an isolated canary despite the earlier 4/4 source-contract tests, so that shortcut is not a fix. A revised canary changed the effective retropad device and mapping; a short X tap no longer opened the keyboard, but start/steering/fire were not established for MSX1 or MSX2. Both candidates remain unqualified and undeployed; physical gamepad, raw-mode regression, saves and sustained play are pending. Earlier separate public MSX2 raw start/frame evidence is preserved (2026-10-07). |

[Detailed result and limits](Web-Qualification.md)

## Files and setup

Default container path: `/roms/msx`. Registered scan extensions: `.rom`, `.mx1`, `.mx2`, `.dsk`, `.fdi`, `.cas`, `.m3u`, `.zip`, `.7z`. These extensions are scanner metadata, not a promise that every archive or disc layout boots.

| System file | Requirement | Purpose |
| --- | --- | --- |
| `MSX.ROM` | Required | MSX BIOS |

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
