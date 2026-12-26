# Nintendo Wii

[Systems](Systems.md) · [Cores](Cores.md) · [Client matrix](Client-Core-Matrix.md) · [Troubleshooting](Troubleshooting.md)

| Beta 1 | Native only |
| --- | --- |
| System ID | `wii` |
| Default core | [`dolphin`](Core-dolphin.md) |
| Playback | Browse only in the Web Player. [Native client required](Clients.md). |
| RetroAchievements | No Web achievement support listed |
| Cloud saves | No server target listed for this system/core |
| Cheats | Check the [game version and mode](Achievements-and-Cheats.md). No title-specific result claimed. |
| Maximum players | Not verified for this build. |

## Files and setup

Default container path: `/roms/wii`. Registered scan extensions: `.iso`, `.wbfs`, `.ciso`, `.gcz`, `.wia`, `.rvz`, `.nfs`, `.dol`, `.elf`, `.tgc`, `.wad`. These extensions are scanner metadata, not a promise that every archive or disc layout boots.

| System file | Requirement | Purpose |
| --- | --- | --- |
| None in the registry | — | Native providers may have additional requirements. |

Supply your own authorized files through [BIOS and firmware](BIOS-and-Firmware.md). Check [library formats](Library-and-Media.md) before scanning a disc or multi-file game.

## Core choices

| Core | Role | RetroAchievements | Cloud-save mapping |
| --- | --- | --- | --- |
| [`dolphin`](Core-dolphin.md) | Default | No achievement mapping for this core | No server target |
| [`ishiiruka`](Core-ishiiruka.md) | Alternative | No achievement mapping for this core | No server target |
| [`dolphin-standalone`](Core-dolphin-standalone.md) | Achievement variant | Native integration not included | No server target |

These are server mappings, not a guarantee that two clients can exchange a save. [Test a restore](Saves-and-Accounts.md) before switching cores.

[Native client availability](Clients.md)
