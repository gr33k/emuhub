# Sega Saturn

[Systems](Systems.md) · [Cores](Cores.md) · [Client matrix](Client-Core-Matrix.md) · [Troubleshooting](Troubleshooting.md)

| Beta 1 | Web |
| --- | --- |
| System ID | `segaSaturn` |
| Default core | [`yabause`](Core-yabause.md) |
| Playback | Not in the four-game public installation check. |
| RetroAchievements | [`yabause`](Core-yabause.md) · [Web support](Web-Achievements.md) |
| Cloud saves | Server mapping: `battery` / `.srm` |
| Cheats | Check the [game version and mode](Achievements-and-Cheats.md). No title-specific result claimed. |
| Maximum players | Not verified for this build. |

## Files and setup

Default container path: `/roms/segaSaturn`. Registered scan extensions: `.chd`, `.cue`, `.iso`. These extensions are scanner metadata, not a promise that every archive or disc layout boots.

| System file | Requirement | Purpose |
| --- | --- | --- |
| `saturn_bios.bin` | Required | Saturn BIOS (Yabause) |
| `mpr-17933.bin` | Optional | Saturn US/EU BIOS (Beetle Saturn) |
| `sega_101.bin` | Optional | Saturn JP BIOS (Beetle Saturn) |

Supply your own authorized files through [BIOS and firmware](BIOS-and-Firmware.md). Check [library formats](Library-and-Media.md) before scanning a disc or multi-file game.

## Core choices

| Core | Role | RetroAchievements | Cloud-save mapping |
| --- | --- | --- | --- |
| [`yabause`](Core-yabause.md) | Default | Qualified Web core | Server mapping: `battery` / `.srm` |

These are server mappings, not a guarantee that two clients can exchange a save. [Test a restore](Saves-and-Accounts.md) before switching cores.

[Controls](Controls.md) · [Player menu](Player-Menu.md) · [Help with files](Library-and-Media.md)
