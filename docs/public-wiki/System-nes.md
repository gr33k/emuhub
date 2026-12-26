# NES

[Systems](Systems.md) · [Cores](Cores.md) · [Client matrix](Client-Core-Matrix.md) · [Troubleshooting](Troubleshooting.md)

| Beta 2 | Web |
| --- | --- |
| System ID | `nes` |
| Default core | [`nestopia`](Core-nestopia.md) |
| Playback | Super Mario Bros. reached the World 1-1 intro. [Public Beta 2 test](Release-Status.md). |
| RetroAchievements | [`fceumm-ra-casual`](Core-fceumm-ra-casual.md) · [Web support](Web-Achievements.md) |
| Cloud saves | Server mapping: `battery` / `.srm` |
| Cheats | Check the [game version and mode](Achievements-and-Cheats.md). No title-specific result claimed. |
| Maximum players | Not verified for this build. |

## Files and setup

Default container path: `/roms/nes`. Registered scan extensions: `.nes`, `.zip`. These extensions are scanner metadata, not a promise that every archive or disc layout boots.

| System file | Requirement | Purpose |
| --- | --- | --- |
| `disksys.rom` | Optional | Family Computer Disk System BIOS |
| `gamegenie.nes` | Optional | Game Genie add-on (fceumm only) |

Supply your own authorized files through [BIOS and firmware](BIOS-and-Firmware.md). Check [library formats](Library-and-Media.md) before scanning a disc or multi-file game.

## Core choices

| Core | Role | RetroAchievements | Cloud-save mapping |
| --- | --- | --- | --- |
| [`nestopia`](Core-nestopia.md) | Default | No achievement mapping for this core | Server mapping: `battery` / `.srm` |
| [`fceumm`](Core-fceumm.md) | Alternative | No achievement mapping for this core | Server mapping: `battery` / `.srm` |
| [`quicknes`](Core-quicknes.md) | Alternative | No achievement mapping for this core | No server target |
| [`fceumm-ra-casual`](Core-fceumm-ra-casual.md) | Achievement variant | Qualified Web core | Server mapping: `battery` / `.srm` |

These are server mappings, not a guarantee that two clients can exchange a save. [Test a restore](Saves-and-Accounts.md) before switching cores.

[Controls](Controls.md) · [Player menu](Player-Menu.md) · [Help with files](Library-and-Media.md)
