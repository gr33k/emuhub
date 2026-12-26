# Nintendo GameCube

[All systems](Systems.md) · [Core catalog](Cores.md) · [Feature meanings](Feature-Support.md)

| Item | Current record |
| --- | --- |
| System ID | `gamecube` |
| Availability | Beta; check client routing |
| Default / preferred starting core | [`dolphin`](Core-dolphin.md); saved settings and native clients can override it |
| RetroAchievements | `dolphin-standalone`: standalone_gap in the recorded matrix (2026-10-25) |
| Cloud saves | No server target listed for this system/core |
| Cheats | Title/core-specific; no fresh execution test in this documentation pass |
| Maximum players | Not qualified for this client/core; no supported maximum is asserted |
| Tested status | EXPERIMENTAL / UNQUALIFIED — browser Dolphin and Ishiiruka; The existing compatibility report records Chrome hangs before game content. Use a separately qualified native client; this is not a fresh browser test (2026-10-07). |

## Files and setup

Default container path: `/roms/gamecube`. Registered scan extensions: `.gcm`, `.bin`, `.iso`, `.gcz`, `.ciso`, `.wbfs`, `.wia`, `.rvz`, `.nfs`, `.dol`, `.elf`, `.tgc`, `.wad`. These extensions are scanner metadata, not a promise that every archive or disc layout boots.

| System file | Requirement | Purpose |
| --- | --- | --- |
| None in the registry | — | Native providers may have additional requirements. |

Supply your own authorized files through [BIOS and firmware](BIOS-and-Firmware.md). Check [library formats](Library-and-Media.md) before scanning a disc or multi-file game.

## Core choices

| Core | Role | RetroAchievements | Cloud-save mapping |
| --- | --- | --- | --- |
| [`dolphin`](Core-dolphin.md) | Registry default | No earning lane listed in the reviewed EmuHub matrix | No server target listed for this system/core |
| [`ishiiruka`](Core-ishiiruka.md) | Registered alternate | No earning lane listed in the reviewed EmuHub matrix | No server target listed for this system/core |
| [`dolphin-standalone`](Core-dolphin-standalone.md) | Achievement lane | `dolphin-standalone`: standalone_gap in the recorded matrix (2026-10-25) | No server target listed for this system/core |

Achievement qualification refers to the named earning lane and its recorded date; it does not qualify all alternate cores or native clients. Cloud mappings do not prove cross-client compatibility.

## Before a long session

Select this system and core in the live Help page for controls. Confirm game-owned picture, audio, input, sustained play, save/restore and clean Exit on the client you intend to use. Test every intended player in a multiplayer title. Keep untested features marked open.
