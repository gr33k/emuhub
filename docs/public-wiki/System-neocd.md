# Neo Geo CD

[All systems](Systems.md) · [Core catalog](Cores.md) · [Feature meanings](Feature-Support.md)

| Item | Current record |
| --- | --- |
| System ID | `neocd` |
| Availability | Registered; check client routing |
| Default / preferred starting core | [`neocd`](Core-neocd.md); saved settings and native clients can override it |
| RetroAchievements | `neocd-ra-casual`: qualified in the recorded matrix (2026-10-25) |
| Cloud saves | Server mapping: `battery` / `.srm`; client round trip not established by this mapping |
| Cheats | Title/core-specific; no fresh execution test in this documentation pass |
| Maximum players | Not qualified for this client/core; no supported maximum is asserted |
| Tested status | NOT RETESTED in this documentation pass. A registered core is not a gameplay qualification. |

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
| [`neocd`](Core-neocd.md) | Registry default | No earning lane listed in the reviewed EmuHub matrix | Server mapping: `battery` / `.srm`; client round trip not established by this mapping |
| [`neocd-ra-casual`](Core-neocd-ra-casual.md) | Achievement lane | `neocd-ra-casual`: qualified in the recorded matrix (2026-10-25) | Server mapping: `battery` / `.srm`; client round trip not established by this mapping |

Achievement qualification refers to the named earning lane and its recorded date; it does not qualify all alternate cores or native clients. Cloud mappings do not prove cross-client compatibility.

## Before a long session

Select this system and core in the live Help page for controls. Confirm game-owned picture, audio, input, sustained play, save/restore and clean Exit on the client you intend to use. Test every intended player in a multiplayer title. Keep untested features marked open.
