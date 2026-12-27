# Sega Saturn

[Systems](Systems.md) · [Cores](Cores.md) · [Client matrix](Client-Core-Matrix.md) · [Troubleshooting](Troubleshooting.md)

| Player | Web Player |
| --- | --- |
| System ID | `segaSaturn` |
| Default core | [`yabause`](Core-yabause.md) |
| Playback | Use the [Web Player](Frontend.md) in a desktop browser. |
| RetroAchievements | [`yabause`](Core-yabause.md) · [Web support](Web-Achievements.md) |
| Cloud saves | Server mapping: `battery` / `.srm` |
| Cheats | Check the [game version and mode](Achievements-and-Cheats.md). |
| Maximum players | Check the game and [controller setup](Controls.md). |

## Files and setup

Default container path: `/roms/segaSaturn`. File types the scanner recognizes: `.chd`, `.cue`, `.iso`.

| System file | Requirement | Purpose |
| --- | --- | --- |
| `saturn_bios.bin` | Required | Saturn BIOS (Yabause) |
| `mpr-17933.bin` | Optional | Saturn US/EU BIOS (Beetle Saturn) |
| `sega_101.bin` | Optional | Saturn JP BIOS (Beetle Saturn) |

Supply your own authorized files through [BIOS and firmware](BIOS-and-Firmware.md). Check [library formats](Library-and-Media.md) before scanning a disc or multi-file game.

## Core choices

| Core | Role | RetroAchievements | Cloud-save mapping |
| --- | --- | --- | --- |
| [`yabause`](Core-yabause.md) | Default | Qualified Web core | Server mapping: `battery` / `.srm` |

Save formats can differ between emulators. [Back up your saves](Saves-and-Accounts.md) before switching cores.

[Controls](Controls.md) · [Player menu](Player-Menu.md) · [Help with files](Library-and-Media.md)
