# Nintendo 64

[Systems](Systems.md) · [Cores](Cores.md) · [Client matrix](Client-Core-Matrix.md) · [Troubleshooting](Troubleshooting.md)

| Beta 1 | Web |
| --- | --- |
| System ID | `n64` |
| Default core | [`mupen64plus_next`](Core-mupen64plus_next.md) |
| Playback | Not in the four-game public installation check. |
| RetroAchievements | [`mupen64plus_next-ra-casual`](Core-mupen64plus_next-ra-casual.md) · [Web support](Web-Achievements.md) |
| Cloud saves | Server mapping: `battery` / `.srm` |
| Cheats | Check the [game version and mode](Achievements-and-Cheats.md). No title-specific result claimed. |
| Maximum players | Not verified for this build. |

## Files and setup

Default container path: `/roms/n64`. Registered scan extensions: `.n64`, `.z64`, `.v64`, `.zip`. These extensions are scanner metadata, not a promise that every archive or disc layout boots.

| System file | Requirement | Purpose |
| --- | --- | --- |
| None in the registry | — | Native providers may have additional requirements. |

Supply your own authorized files through [BIOS and firmware](BIOS-and-Firmware.md). Check [library formats](Library-and-Media.md) before scanning a disc or multi-file game.

## Core choices

| Core | Role | RetroAchievements | Cloud-save mapping |
| --- | --- | --- | --- |
| [`mupen64plus_next`](Core-mupen64plus_next.md) | Default | No achievement mapping for this core | Server mapping: `battery` / `.srm` |
| [`parallel_n64`](Core-parallel_n64.md) | Alternative | No achievement mapping for this core | Server mapping: `battery` / `.srm` |
| [`mupen64plus_next-ra-casual`](Core-mupen64plus_next-ra-casual.md) | Achievement variant | Qualified Web core | Server mapping: `battery` / `.srm` |

These are server mappings, not a guarantee that two clients can exchange a save. [Test a restore](Saves-and-Accounts.md) before switching cores.

[Controls](Controls.md) · [Player menu](Player-Menu.md) · [Help with files](Library-and-Media.md)
