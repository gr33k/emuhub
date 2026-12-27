# Sega Dreamcast

[Systems](Systems.md) · [Cores](Cores.md) · [Client matrix](Client-Core-Matrix.md) · [Troubleshooting](Troubleshooting.md)

| Player | Web beta |
| --- | --- |
| System ID | `dreamcast` |
| Default core | [`flycast`](Core-flycast.md) |
| Playback | Play in the [Web Player](Frontend.md). Performance varies by device and game. |
| RetroAchievements | [`flycast`](Core-flycast.md) · [Web support](Web-Achievements.md) |
| Cloud saves | Server mapping: `battery` / `.srm` |
| Cheats | Check the [game version and mode](Achievements-and-Cheats.md). |
| Maximum players | Check the game and [controller setup](Controls.md). |

## Files and setup

Default container path: `/roms/dreamcast`. File types the scanner recognizes: `.chd`, `.m3u`, `.gdi`, `.cdi`, `.cue`, `.zip`, `.7z`, `.rar`.

| System file | Requirement | Purpose |
| --- | --- | --- |
| `dc_boot.bin` | Optional | Dreamcast BIOS / Boot ROM |
| `dc_flash.bin` | Optional | Dreamcast Flash ROM |

Supply your own authorized files through [BIOS and firmware](BIOS-and-Firmware.md). Check [library formats](Library-and-Media.md) before scanning a disc or multi-file game.

## Core choices

| Core | Role | RetroAchievements | Cloud-save mapping |
| --- | --- | --- | --- |
| [`flycast`](Core-flycast.md) | Default | Qualified Web core | Server mapping: `battery` / `.srm` |

Save formats can differ between emulators. [Back up your saves](Saves-and-Accounts.md) before switching cores.

[Controls](Controls.md) · [Player menu](Player-Menu.md) · [Help with files](Library-and-Media.md)
