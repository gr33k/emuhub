# Sega Dreamcast

[Systems](Systems.md) · [Cores](Cores.md) · [Client matrix](Client-Core-Matrix.md) · [Troubleshooting](Troubleshooting.md)

| Beta 1 | Web beta |
| --- | --- |
| System ID | `dreamcast` |
| Default core | [`flycast`](Core-flycast.md) |
| Playback | Not in the four-game public installation check. |
| RetroAchievements | [`flycast`](Core-flycast.md) · [Web support](Web-Achievements.md) |
| Cloud saves | Server mapping: `battery` / `.srm` |
| Cheats | Check the [game version and mode](Achievements-and-Cheats.md). No title-specific result claimed. |
| Maximum players | Not verified for this build. |

## Files and setup

Default container path: `/roms/dreamcast`. Registered scan extensions: `.chd`, `.m3u`, `.gdi`, `.cdi`, `.cue`, `.zip`, `.7z`, `.rar`. These extensions are scanner metadata, not a promise that every archive or disc layout boots.

| System file | Requirement | Purpose |
| --- | --- | --- |
| `dc_boot.bin` | Optional | Dreamcast BIOS / Boot ROM |
| `dc_flash.bin` | Optional | Dreamcast Flash ROM |

Supply your own authorized files through [BIOS and firmware](BIOS-and-Firmware.md). Check [library formats](Library-and-Media.md) before scanning a disc or multi-file game.

## Core choices

| Core | Role | RetroAchievements | Cloud-save mapping |
| --- | --- | --- | --- |
| [`flycast`](Core-flycast.md) | Default | Qualified Web core | Server mapping: `battery` / `.srm` |

These are server mappings, not a guarantee that two clients can exchange a save. [Test a restore](Saves-and-Accounts.md) before switching cores.

[Controls](Controls.md) · [Player menu](Player-Menu.md) · [Help with files](Library-and-Media.md)
