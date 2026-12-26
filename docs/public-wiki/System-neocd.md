# Neo Geo CD

[Systems](Systems.md) · [Cores](Cores.md) · [Client matrix](Client-Core-Matrix.md) · [Troubleshooting](Troubleshooting.md)

| Beta 1 | Web |
| --- | --- |
| System ID | `neocd` |
| Default core | [`neocd`](Core-neocd.md) |
| Playback | Not in the four-game public installation check. |
| RetroAchievements | [`neocd-ra-casual`](Core-neocd-ra-casual.md) · [Web support](Web-Achievements.md) |
| Cloud saves | Server mapping: `battery` / `.srm` |
| Cheats | Check the [game version and mode](Achievements-and-Cheats.md). No title-specific result claimed. |
| Maximum players | Not verified for this build. |

## Files and setup

Default container path: `/roms/neocd`. Registered scan extensions: `.cue`, `.chd`. These extensions are scanner metadata, not a promise that every archive or disc layout boots.

| System file | Requirement | Purpose |
| --- | --- | --- |
| `neocdz.zip` | Optional | Neo Geo CDZ BIOS archive for FBNeo / legacy sets |
| `neocd.bin` | Optional | Neo Geo CDZ BIOS (MAME) |
| `front-sp1.bin` | Optional | Neo Geo CD Front Loader BIOS (MAME) |
| `top-sp1.bin` | Optional | Neo Geo CD Top Loader BIOS (MAME) |
| `000-lo.lo` | Optional | Neo Geo CD Y-ZOOM ROM (MAME) |
| `ng-lo.rom` | Optional | Neo Geo CD Y-ZOOM ROM |
| `neocd_f.rom` | Optional | Neo Geo CD Front Loader BIOS |
| `neocd_sf.rom` | Optional | Neo Geo CD Front Loader BIOS (SMKDAN) |
| `neocd_t.rom` | Optional | Neo Geo CD Top Loader BIOS |
| `neocd_st.rom` | Optional | Neo Geo CD Top Loader BIOS (SMKDAN) |
| `neocd_z.rom` | Optional | Neo Geo CDZ BIOS |
| `neocd_sz.rom` | Optional | Neo Geo CDZ BIOS (SMKDAN) |
| `uni-bioscd.rom` | Optional | Neo Geo CD Universe BIOS 3.3 |

Supply your own authorized files through [BIOS and firmware](BIOS-and-Firmware.md). Check [library formats](Library-and-Media.md) before scanning a disc or multi-file game.

## Core choices

| Core | Role | RetroAchievements | Cloud-save mapping |
| --- | --- | --- | --- |
| [`neocd`](Core-neocd.md) | Default | No achievement mapping for this core | Server mapping: `battery` / `.srm` |
| [`neocd-ra-casual`](Core-neocd-ra-casual.md) | Achievement variant | Qualified Web core | Server mapping: `battery` / `.srm` |

These are server mappings, not a guarantee that two clients can exchange a save. [Test a restore](Saves-and-Accounts.md) before switching cores.

[Controls](Controls.md) · [Player menu](Player-Menu.md) · [Help with files](Library-and-Media.md)
