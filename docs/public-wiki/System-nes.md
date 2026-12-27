# NES

[Systems](Systems.md) · [Cores](Cores.md) · [Client matrix](Client-Core-Matrix.md) · [Troubleshooting](Troubleshooting.md)

| Player | Web Player |
| --- | --- |
| System ID | `nes` |
| Default core | [`nestopia`](Core-nestopia.md) |
| Playback | Use the [Web Player](Frontend.md) in a desktop browser. |
| RetroAchievements | [`fceumm-ra-casual`](Core-fceumm-ra-casual.md) · [Web support](Web-Achievements.md) |
| Cloud saves | Server mapping: `battery` / `.srm` |
| Cheats | Check the [game version and mode](Achievements-and-Cheats.md). |
| Maximum players | Check the game and [controller setup](Controls.md). |

## Files and setup

Default container path: `/roms/nes`. File types the scanner recognizes: `.nes`, `.zip`.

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

Save formats can differ between emulators. [Back up your saves](Saves-and-Accounts.md) before switching cores.

[Controls](Controls.md) · [Player menu](Player-Menu.md) · [Help with files](Library-and-Media.md)
