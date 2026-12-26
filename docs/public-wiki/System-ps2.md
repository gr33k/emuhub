# PlayStation 2

[Systems](Systems.md) · [Cores](Cores.md) · [Client matrix](Client-Core-Matrix.md) · [Troubleshooting](Troubleshooting.md)

| Beta 1 | Native only |
| --- | --- |
| System ID | `ps2` |
| Default core | [`play`](Core-play.md) |
| Playback | Browse only in the Web Player. [Native client required](Clients.md). |
| RetroAchievements | No Web achievement support listed |
| Cloud saves | Server mapping: `memory-card` / `.ps2` |
| Cheats | Check the [game version and mode](Achievements-and-Cheats.md). No title-specific result claimed. |
| Maximum players | Not verified for this build. |

## Files and setup

Default container path: `/roms/ps2`. Registered scan extensions: `.iso`, `.chd`, `.cso`, `.isz`, `.cue`, `.elf`. These extensions are scanner metadata, not a promise that every archive or disc layout boots.

| System file | Requirement | Purpose |
| --- | --- | --- |
| `scph39001.bin` | Required | PS2 SCPH-39001 US BIOS (ARMSX2/PCSX2) |

Supply your own authorized files through [BIOS and firmware](BIOS-and-Firmware.md). Check [library formats](Library-and-Media.md) before scanning a disc or multi-file game.

## Core choices

| Core | Role | RetroAchievements | Cloud-save mapping |
| --- | --- | --- | --- |
| [`play`](Core-play.md) | Default | No achievement mapping for this core | Server mapping: `memory-card` / `.ps2` |
| [`ps2-standalone`](Core-ps2-standalone.md) | Achievement variant | Native integration not included | No server target |

These are server mappings, not a guarantee that two clients can exchange a save. [Test a restore](Saves-and-Accounts.md) before switching cores.

[Native client availability](Clients.md)
