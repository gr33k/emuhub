# Commodore 64

[Systems](Systems.md) · [Cores](Cores.md) · [Client matrix](Client-Core-Matrix.md) · [Troubleshooting](Troubleshooting.md)

| Player | Web Player |
| --- | --- |
| System ID | `c64` |
| Default core | [`vice_x64sc`](Core-vice_x64sc.md) |
| Playback | Use the [Web Player](Frontend.md) in a desktop browser. |
| RetroAchievements | No Web achievement support listed |
| Cloud saves | Server mapping: `state` / `.state` |
| Cheats | Check the [game version and mode](Achievements-and-Cheats.md). |
| Maximum players | Check the game and [controller setup](Controls.md). |

[Browser compatibility history](Web-Qualification.md)

## Files and setup

Default container path: `/roms/c64`. File types the scanner recognizes: `.d64`, `.t64`, `.prg`, `.crt`, `.zip`.

| System file | Requirement | Purpose |
| --- | --- | --- |
| None listed | — | Check the requirements of your chosen emulator. |

Supply your own authorized files through [BIOS and firmware](BIOS-and-Firmware.md). Check [library formats](Library-and-Media.md) before scanning a disc or multi-file game.

## Core choices

| Core | Role | RetroAchievements | Cloud-save mapping |
| --- | --- | --- | --- |
| [`vice_x64sc`](Core-vice_x64sc.md) | Default | No achievement mapping for this core | Server mapping: `state` / `.state` |
| [`vice_x64`](Core-vice_x64.md) | Alternative | No achievement mapping for this core | No server target |
| [`vice_xscpu64`](Core-vice_xscpu64.md) | Alternative | No achievement mapping for this core | No server target |

Save formats can differ between emulators. [Back up your saves](Saves-and-Accounts.md) before switching cores.

[Controls](Controls.md) · [Player menu](Player-Menu.md) · [Help with files](Library-and-Media.md)
