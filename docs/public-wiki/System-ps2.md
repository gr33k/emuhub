# PlayStation 2

[Systems](Systems.md) · [Cores](Cores.md) · [Client matrix](Client-Core-Matrix.md) · [Troubleshooting](Troubleshooting.md)

| Player | Native beta |
| --- | --- |
| System ID | `ps2` |
| Default core | [`play`](Core-play.md) |
| Playback | Browse in the Web Player. *Avatar: The Last Airbender – Into the Inferno* launched in the [private PS5 beta](PS5-Client.md). |
| RetroAchievements | No Web achievement support listed |
| Cloud saves | Server mapping: `memory-card` / `.ps2` |
| Cheats | Check the [game version and mode](Achievements-and-Cheats.md). |
| Maximum players | Check the game and [controller setup](Controls.md). |

## Files and setup

Default container path: `/roms/ps2`. File types the scanner recognizes: `.iso`, `.chd`, `.cso`, `.isz`, `.cue`, `.elf`.

| System file | Requirement | Purpose |
| --- | --- | --- |
| `scph39001.bin` | Required | PS2 SCPH-39001 US BIOS (ARMSX2/PCSX2) |

Supply your own authorized files through [BIOS and firmware](BIOS-and-Firmware.md). Check [library formats](Library-and-Media.md) before scanning a disc or multi-file game.

## Core choices

| Core | Role | RetroAchievements | Cloud-save mapping |
| --- | --- | --- | --- |
| [`play`](Core-play.md) | Default | No achievement mapping for this core | Server mapping: `memory-card` / `.ps2` |
| [`ps2-standalone`](Core-ps2-standalone.md) | Achievement variant | Native integration not included | No server target |

Save formats can differ between emulators. [Back up your saves](Saves-and-Accounts.md) before switching cores.

[Native client availability](Clients.md)
