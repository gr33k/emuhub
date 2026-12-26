# Philips P2000T

[Systems](Systems.md) · [Cores](Cores.md) · [Client matrix](Client-Core-Matrix.md) · [Troubleshooting](Troubleshooting.md)

| Beta 1 | Web |
| --- | --- |
| System ID | `p2000` |
| Default core | [`m2000`](Core-m2000.md) |
| Playback | Not in the four-game public installation check. |
| RetroAchievements | No Web achievement support listed |
| Cloud saves | Server mapping: `state` / `.state` |
| Cheats | Check the [game version and mode](Achievements-and-Cheats.md). No title-specific result claimed. |
| Maximum players | Not verified for this build. |

Earlier result: current prompt / input pending. [Historical tests](Web-Qualification.md) are separate from the public Beta 1 install.

## Files and setup

Default container path: `/roms/p2000`. Registered scan extensions: `.cas`, `.zip`. These extensions are scanner metadata, not a promise that every archive or disc layout boots.

| System file | Requirement | Purpose |
| --- | --- | --- |
| None in the registry | — | Native providers may have additional requirements. |

Supply your own authorized files through [BIOS and firmware](BIOS-and-Firmware.md). Check [library formats](Library-and-Media.md) before scanning a disc or multi-file game.

## Core choices

| Core | Role | RetroAchievements | Cloud-save mapping |
| --- | --- | --- | --- |
| [`m2000`](Core-m2000.md) | Default | No achievement mapping for this core | Server mapping: `state` / `.state` |

These are server mappings, not a guarantee that two clients can exchange a save. [Test a restore](Saves-and-Accounts.md) before switching cores.

[Controls](Controls.md) · [Player menu](Player-Menu.md) · [Help with files](Library-and-Media.md)
