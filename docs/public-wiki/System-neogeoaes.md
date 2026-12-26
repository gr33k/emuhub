# Neo Geo

[Systems](Systems.md) · [Cores](Cores.md) · [Client matrix](Client-Core-Matrix.md) · [Troubleshooting](Troubleshooting.md)

| Beta 1 | Web |
| --- | --- |
| System ID | `neogeoaes` |
| Default core | [`fbneo`](Core-fbneo.md) |
| Playback | Not in the four-game public installation check. |
| RetroAchievements | [`fbneo_neogeo-ra-casual`](Core-fbneo_neogeo-ra-casual.md) · [Web support](Web-Achievements.md) · Metal Slug: award recorded for the matched mslug set. Other sets need individual checks. |
| Cloud saves | Server mapping: `state` / `.state` |
| Cheats | Check the [game version and mode](Achievements-and-Cheats.md). No title-specific result claimed. |
| Maximum players | Not verified for this build. |

## Files and setup

Default container path: `/roms/neogeoaes`. Registered scan extensions: `.zip`. These extensions are scanner metadata, not a promise that every archive or disc layout boots.

| System file | Requirement | Purpose |
| --- | --- | --- |
| `neogeo.zip` | Required | Neo Geo BIOS with AES system ROMs |
| `aes.zip` | Optional | Neo Geo AES BIOS for Geolith-compatible clients |

Supply your own authorized files through [BIOS and firmware](BIOS-and-Firmware.md). Check [library formats](Library-and-Media.md) before scanning a disc or multi-file game.

## Core choices

| Core | Role | RetroAchievements | Cloud-save mapping |
| --- | --- | --- | --- |
| [`fbneo`](Core-fbneo.md) | Default | No achievement mapping for this core | Server mapping: `state` / `.state` |
| [`fbalpha2012_neogeo`](Core-fbalpha2012_neogeo.md) | Alternative | No achievement mapping for this core | Server mapping: `state` / `.state` |
| [`fbneo_neogeo-ra-casual`](Core-fbneo_neogeo-ra-casual.md) | Achievement variant | Qualified Web core · Metal Slug: award recorded for the matched mslug set. Other sets need individual checks. | No server target |

These are server mappings, not a guarantee that two clients can exchange a save. [Test a restore](Saves-and-Accounts.md) before switching cores.

[Controls](Controls.md) · [Player menu](Player-Menu.md) · [Help with files](Library-and-Media.md)
