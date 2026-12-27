# Xbox

[Systems](Systems.md) · [Cores](Cores.md) · [Client matrix](Client-Core-Matrix.md) · [Troubleshooting](Troubleshooting.md)

| Player | Native beta |
| --- | --- |
| System ID | `xbox` |
| Default core | [`xemu`](Core-xemu.md) |
| Playback | Browse in the Web Player. *007: NightFire* launched in the [private PS5 beta](PS5-Client.md). |
| RetroAchievements | No Web achievement support listed |
| Cloud saves | No server target listed for this system/core |
| Cheats | Check the [game version and mode](Achievements-and-Cheats.md). |
| Maximum players | Check the game and [controller setup](Controls.md). |

## Files and setup

Default container path: `/roms/xbox`. File types the scanner recognizes: `.iso`.

| System file | Requirement | Purpose |
| --- | --- | --- |
| `mcpx_1.0.bin` | Required | Xbox MCPX boot ROM |
| `Complex_4627.bin` | Required | Xbox-compatible flash BIOS |

Supply your own authorized files through [BIOS and firmware](BIOS-and-Firmware.md). Check [library formats](Library-and-Media.md) before scanning a disc or multi-file game.

## Core choices

| Core | Role | RetroAchievements | Cloud-save mapping |
| --- | --- | --- | --- |
| [`xemu`](Core-xemu.md) | Default | No achievement mapping for this core | No server target |

Save formats can differ between emulators. [Back up your saves](Saves-and-Accounts.md) before switching cores.

[Native client availability](Clients.md)
