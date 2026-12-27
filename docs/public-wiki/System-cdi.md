# Philips CD-i

[Systems](Systems.md) · [Cores](Cores.md) · [Client matrix](Client-Core-Matrix.md) · [Troubleshooting](Troubleshooting.md)

| Player | Web Player |
| --- | --- |
| System ID | `cdi` |
| Default core | [`same_cdi`](Core-same_cdi.md) |
| Playback | Use the [Web Player](Frontend.md) in a desktop browser. |
| RetroAchievements | No Web achievement support listed |
| Cloud saves | No server target listed for this system/core |
| Cheats | Check the [game version and mode](Achievements-and-Cheats.md). |
| Maximum players | Check the game and [controller setup](Controls.md). |

## Files and setup

Default container path: `/roms/cdi`. File types the scanner recognizes: `.chd`, `.iso`.

| System file | Requirement | Purpose |
| --- | --- | --- |
| `cdibios.zip` | Required | CD-i BIOS bundle (cdi200, cdi220b, slave test ROM) |
| `cdimono1.zip` | Required | CD-i Mono1 BIOS bundle |
| `cdimono2.zip` | Optional | CD-i Mono2 / Digital Video Cartridge BIOS bundle |

Supply your own authorized files through [BIOS and firmware](BIOS-and-Firmware.md). Check [library formats](Library-and-Media.md) before scanning a disc or multi-file game.

## Core choices

| Core | Role | RetroAchievements | Cloud-save mapping |
| --- | --- | --- | --- |
| [`same_cdi`](Core-same_cdi.md) | Default | No achievement mapping for this core | No server target |

Save formats can differ between emulators. [Back up your saves](Saves-and-Accounts.md) before switching cores.

[Controls](Controls.md) · [Player menu](Player-Menu.md) · [Help with files](Library-and-Media.md)
