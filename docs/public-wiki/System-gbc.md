# Game Boy Color

[Systems](Systems.md) · [Cores](Cores.md) · [Client matrix](Client-Core-Matrix.md) · [Troubleshooting](Troubleshooting.md)

| Player | Web Player |
| --- | --- |
| System ID | `gbc` |
| Default core | [`gambatte`](Core-gambatte.md) |
| Playback | Use the [Web Player](Frontend.md) in a desktop browser. |
| RetroAchievements | [`gambatte-ra-casual`](Core-gambatte-ra-casual.md) · [Web support](Web-Achievements.md) |
| Cloud saves | Server mapping: `battery` / `.srm` |
| Cheats | Check the [game version and mode](Achievements-and-Cheats.md). |
| Maximum players | Check the game and [controller setup](Controls.md). |

## Files and setup

Default container path: `/roms/gbc`. File types the scanner recognizes: `.gbc`, `.zip`.

| System file | Requirement | Purpose |
| --- | --- | --- |
| `gbc_bios.bin` | Optional | Game Boy Color BIOS |

Supply your own authorized files through [BIOS and firmware](BIOS-and-Firmware.md). Check [library formats](Library-and-Media.md) before scanning a disc or multi-file game.

## Core choices

| Core | Role | RetroAchievements | Cloud-save mapping |
| --- | --- | --- | --- |
| [`gambatte`](Core-gambatte.md) | Default | No achievement mapping for this core | Server mapping: `battery` / `.srm` |
| [`DoubleCherryGB`](Core-DoubleCherryGB.md) | Alternative | No achievement mapping for this core | No server target |
| [`tgbdual`](Core-tgbdual.md) | Alternative | No achievement mapping for this core | No server target |
| [`gearboy`](Core-gearboy.md) | Alternative | No achievement mapping for this core | No server target |
| [`gambatte-ra-casual`](Core-gambatte-ra-casual.md) | Achievement variant | Qualified Web core | Server mapping: `battery` / `.srm` |

Save formats can differ between emulators. [Back up your saves](Saves-and-Accounts.md) before switching cores.

[Controls](Controls.md) · [Player menu](Player-Menu.md) · [Help with files](Library-and-Media.md)
