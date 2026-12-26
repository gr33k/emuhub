# Nintendo Switch 2

[Systems](Systems.md) · [Cores](Cores.md) · [Client matrix](Client-Core-Matrix.md) · [Troubleshooting](Troubleshooting.md)

| Beta 2 | Native only |
| --- | --- |
| System ID | `switch2` |
| Default core | [`eglantineps5`](Core-eglantineps5.md) |
| Playback | Browse only in the Web Player. [Native client required](Clients.md). |
| RetroAchievements | No Web achievement support listed |
| Cloud saves | No server target listed for this system/core |
| Cheats | Check the [game version and mode](Achievements-and-Cheats.md). No title-specific result claimed. |
| Maximum players | Not verified for this build. |

## Files and setup

Default container path: `/roms/switch2`. Registered scan extensions: `.nsp`, `.xci`. These extensions are scanner metadata, not a promise that every archive or disc layout boots.

Place `.nup` packages directly in `/roms/switch2`. The Web Player lists visible packages once and refreshes the count after catalog changes. Detection does not verify native playback. This is a game library, not a client installed on a Switch 2.

| System file | Requirement | Purpose |
| --- | --- | --- |
| None in the registry | — | Native providers may have additional requirements. |

Supply your own authorized files through [BIOS and firmware](BIOS-and-Firmware.md). Check [library formats](Library-and-Media.md) before scanning a disc or multi-file game.

## Core choices

| Core | Role | RetroAchievements | Cloud-save mapping |
| --- | --- | --- | --- |
| [`eglantineps5`](Core-eglantineps5.md) | Default | No achievement mapping for this core | No server target |

These are server mappings, not a guarantee that two clients can exchange a save. [Test a restore](Saves-and-Accounts.md) before switching cores.

[Native client availability](Clients.md)
