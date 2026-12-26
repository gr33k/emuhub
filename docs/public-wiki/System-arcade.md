# Arcade (MAME)

[Systems](Systems.md) · [Cores](Cores.md) · [Client matrix](Client-Core-Matrix.md) · [Troubleshooting](Troubleshooting.md)

| Beta 1 | Web |
| --- | --- |
| System ID | `arcade` |
| Default core | [`mame2003_plus`](Core-mame2003_plus.md) |
| Playback | Not in the four-game public installation check. |
| RetroAchievements | [`fbneo`](Core-fbneo.md) · [Web support](Web-Achievements.md) |
| Cloud saves | Server mapping: `state` / `.state` |
| Cheats | Check the [game version and mode](Achievements-and-Cheats.md). No title-specific result claimed. |
| Maximum players | Not verified for this build. |

## Files and setup

Default container path: `/roms/arcade`. Registered scan extensions: `.zip`. These extensions are scanner metadata, not a promise that every archive or disc layout boots.

| System file | Requirement | Purpose |
| --- | --- | --- |
| None in the registry | — | Native providers may have additional requirements. |

Supply your own authorized files through [BIOS and firmware](BIOS-and-Firmware.md). Check [library formats](Library-and-Media.md) before scanning a disc or multi-file game.

## Core choices

| Core | Role | RetroAchievements | Cloud-save mapping |
| --- | --- | --- | --- |
| [`mame2003_plus`](Core-mame2003_plus.md) | Default | No achievement mapping for this core | Server mapping: `state` / `.state` |
| [`mame2003`](Core-mame2003.md) | Alternative | No achievement mapping for this core | Server mapping: `state` / `.state` |
| [`fbneo`](Core-fbneo.md) | Alternative | Qualified Web core | Server mapping: `state` / `.state` |
| [`fbalpha2012`](Core-fbalpha2012.md) | Alternative | No achievement mapping for this core | Server mapping: `state` / `.state` |
| [`fbalpha2012_neogeo`](Core-fbalpha2012_neogeo.md) | Alternative | No achievement mapping for this core | Server mapping: `state` / `.state` |
| [`fbalpha2012_cps1`](Core-fbalpha2012_cps1.md) | Alternative | No achievement mapping for this core | Server mapping: `state` / `.state` |
| [`fbalpha2012_cps2`](Core-fbalpha2012_cps2.md) | Alternative | No achievement mapping for this core | Server mapping: `state` / `.state` |
| [`mame2000`](Core-mame2000.md) | Alternative | No achievement mapping for this core | Server mapping: `state` / `.state` |

These are server mappings, not a guarantee that two clients can exchange a save. [Test a restore](Saves-and-Accounts.md) before switching cores.

[Controls](Controls.md) · [Player menu](Player-Menu.md) · [Help with files](Library-and-Media.md)
