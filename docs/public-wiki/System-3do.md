# 3DO

[Systems](Systems.md) · [Cores](Cores.md) · [Client matrix](Client-Core-Matrix.md) · [Troubleshooting](Troubleshooting.md)

| Beta 1 | Web |
| --- | --- |
| System ID | `3do` |
| Default core | [`opera`](Core-opera.md) |
| Playback | Not in the four-game public installation check. |
| RetroAchievements | [`opera-ra-casual`](Core-opera-ra-casual.md) · [Web support](Web-Achievements.md) |
| Cloud saves | Server mapping: `battery` / `.srm` |
| Cheats | Check the [game version and mode](Achievements-and-Cheats.md). No title-specific result claimed. |
| Maximum players | Not verified for this build. |

## Files and setup

Default container path: `/roms/3do`. Registered scan extensions: `.chd`, `.cue`, `.iso`. These extensions are scanner metadata, not a promise that every archive or disc layout boots.

| System file | Requirement | Purpose |
| --- | --- | --- |
| `panafz1.bin` | Required | Panasonic FZ-1 |
| `panafz10.bin` | Optional | Panasonic FZ-10 |
| `goldstar.bin` | Optional | Goldstar GDO-101M |
| `sanyotry.bin` | Optional | Sanyo TRY IMP-21J |

Supply your own authorized files through [BIOS and firmware](BIOS-and-Firmware.md). Check [library formats](Library-and-Media.md) before scanning a disc or multi-file game.

## Core choices

| Core | Role | RetroAchievements | Cloud-save mapping |
| --- | --- | --- | --- |
| [`opera`](Core-opera.md) | Default | No achievement mapping for this core | Server mapping: `battery` / `.srm` |
| [`opera-ra-casual`](Core-opera-ra-casual.md) | Achievement variant | Qualified Web core | Server mapping: `battery` / `.srm` |

These are server mappings, not a guarantee that two clients can exchange a save. [Test a restore](Saves-and-Accounts.md) before switching cores.

[Controls](Controls.md) · [Player menu](Player-Menu.md) · [Help with files](Library-and-Media.md)
