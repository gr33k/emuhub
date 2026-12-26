# PlayStation Vita

[Systems](Systems.md) · [Cores](Cores.md) · [Client matrix](Client-Core-Matrix.md) · [Troubleshooting](Troubleshooting.md)

| Beta 2 | Native only |
| --- | --- |
| System ID | `vita` |
| Default core | [`vita3k`](Core-vita3k.md) |
| Playback | Browse only in the Web Player. [Native client required](Clients.md). |
| RetroAchievements | No Web achievement support listed |
| Cloud saves | Server mapping: `native-bundle` / `.vitasave` |
| Cheats | Check the [game version and mode](Achievements-and-Cheats.md). No title-specific result claimed. |
| Maximum players | Not verified for this build. |

## Files and setup

Default container path: `/roms/vita`. Registered scan extensions: `.vpk`. These extensions are scanner metadata, not a promise that every archive or disc layout boots.

The scanner also recognizes prepared Vita3K-Ready ZIPs. After scanning, reopen the wheel to see the refreshed count. The Web Player does not convert archives or run Vita games.

| System file | Requirement | Purpose |
| --- | --- | --- |
| None in the registry | — | Native providers may have additional requirements. |

Supply your own authorized files through [BIOS and firmware](BIOS-and-Firmware.md). Check [library formats](Library-and-Media.md) before scanning a disc or multi-file game.

## Core choices

| Core | Role | RetroAchievements | Cloud-save mapping |
| --- | --- | --- | --- |
| [`vita3k`](Core-vita3k.md) | Default | No achievement mapping for this core | Server mapping: `native-bundle` / `.vitasave` |

These are server mappings, not a guarantee that two clients can exchange a save. [Test a restore](Saves-and-Accounts.md) before switching cores.

[Native client availability](Clients.md)
