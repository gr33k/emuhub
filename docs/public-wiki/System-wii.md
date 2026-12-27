# Nintendo Wii

[Systems](Systems.md) · [Cores](Cores.md) · [Client matrix](Client-Core-Matrix.md) · [Troubleshooting](Troubleshooting.md)

| Player | Native beta |
| --- | --- |
| System ID | `wii` |
| Default core | [`dolphin`](Core-dolphin.md) |
| Playback | Browse in the Web Player. *The Legend of Zelda: Skyward Sword* launched in the [private PS5 beta](PS5-Client.md). |
| RetroAchievements | No Web achievement support listed |
| Cloud saves | No server target listed for this system/core |
| Cheats | Check the [game version and mode](Achievements-and-Cheats.md). |
| Maximum players | Check the game and [controller setup](Controls.md). |

## Files and setup

Default container path: `/roms/wii`. File types the scanner recognizes: `.iso`, `.wbfs`, `.ciso`, `.gcz`, `.wia`, `.rvz`, `.nfs`, `.dol`, `.elf`, `.tgc`, `.wad`.

| System file | Requirement | Purpose |
| --- | --- | --- |
| None listed | — | Check the requirements of your chosen emulator. |

Supply your own authorized files through [BIOS and firmware](BIOS-and-Firmware.md). Check [library formats](Library-and-Media.md) before scanning a disc or multi-file game.

## Core choices

| Core | Role | RetroAchievements | Cloud-save mapping |
| --- | --- | --- | --- |
| [`dolphin`](Core-dolphin.md) | Default | No achievement mapping for this core | No server target |
| [`ishiiruka`](Core-ishiiruka.md) | Alternative | No achievement mapping for this core | No server target |
| [`dolphin-standalone`](Core-dolphin-standalone.md) | Achievement variant | Native integration not included | No server target |

Save formats can differ between emulators. [Back up your saves](Saves-and-Accounts.md) before switching cores.

[Native client availability](Clients.md)
