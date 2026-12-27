# ZX Spectrum

[Systems](Systems.md) · [Cores](Cores.md) · [Client matrix](Client-Core-Matrix.md) · [Troubleshooting](Troubleshooting.md)

| Player | Web Player |
| --- | --- |
| System ID | `zxspectrum` |
| Default core | [`fuse`](Core-fuse.md) |
| Playback | Browser support is limited. [Check compatibility](Web-Qualification.md) before setting up a game. |
| RetroAchievements | No Web achievement support listed |
| Cloud saves | Server mapping: `state` / `.state` |
| Cheats | Check the [game version and mode](Achievements-and-Cheats.md). |
| Maximum players | Check the game and [controller setup](Controls.md). |

[Browser compatibility history](Web-Qualification.md)

## Files and setup

Default container path: `/roms/zxspectrum`. File types the scanner recognizes: `.tzx`, `.tap`, `.z80`, `.rzx`, `.scl`, `.trd`.

| System file | Requirement | Purpose |
| --- | --- | --- |
| `fuse/128p-0.rom` | Optional | Pentagon 128K ROM 0 |
| `fuse/128p-1.rom` | Optional | Pentagon 128K ROM 1 |
| `fuse/trdos.rom` | Optional | Pentagon TR-DOS ROM |
| `fuse/gluck.rom` | Optional | Pentagon 512K Gluck ROM |
| `fuse/256s-0.rom` | Optional | Scorpion 256K ROM 0 |
| `fuse/256s-1.rom` | Optional | Scorpion 256K ROM 1 |
| `fuse/256s-2.rom` | Optional | Scorpion 256K ROM 2 |
| `fuse/256s-3.rom` | Optional | Scorpion 256K ROM 3 |

Supply your own authorized files through [BIOS and firmware](BIOS-and-Firmware.md). Check [library formats](Library-and-Media.md) before scanning a disc or multi-file game.

## Core choices

| Core | Role | RetroAchievements | Cloud-save mapping |
| --- | --- | --- | --- |
| [`fuse`](Core-fuse.md) | Default | No achievement mapping for this core | Server mapping: `state` / `.state` |

Save formats can differ between emulators. [Back up your saves](Saves-and-Accounts.md) before switching cores.

[Controls](Controls.md) · [Player menu](Player-Menu.md) · [Help with files](Library-and-Media.md)
