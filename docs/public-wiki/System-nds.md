# Nintendo DS

[Systems](Systems.md) · [Cores](Cores.md) · [Client matrix](Client-Core-Matrix.md) · [Troubleshooting](Troubleshooting.md)

| Beta 1 | Web |
| --- | --- |
| System ID | `nds` |
| Default core | [`melonds`](Core-melonds.md) |
| Playback | Not in the four-game public installation check. |
| RetroAchievements | [`melonds`](Core-melonds.md) · [Web support](Web-Achievements.md) |
| Cloud saves | Server mapping: `battery` / `.sav` |
| Cheats | Check the [game version and mode](Achievements-and-Cheats.md). No title-specific result claimed. |
| Maximum players | Not verified for this build. |

## Files and setup

Default container path: `/roms/nds`. Registered scan extensions: `.nds`, `.zip`. These extensions are scanner metadata, not a promise that every archive or disc layout boots.

| System file | Requirement | Purpose |
| --- | --- | --- |
| `bios7.bin` | Required | NDS ARM7 BIOS |
| `bios9.bin` | Required | NDS ARM9 BIOS |
| `firmware.bin` | Required | NDS Firmware |

Supply your own authorized files through [BIOS and firmware](BIOS-and-Firmware.md). Check [library formats](Library-and-Media.md) before scanning a disc or multi-file game.

## Core choices

| Core | Role | RetroAchievements | Cloud-save mapping |
| --- | --- | --- | --- |
| [`melonds`](Core-melonds.md) | Default | Qualified Web core | Server mapping: `battery` / `.sav` |
| [`desmume2015`](Core-desmume2015.md) | Alternative | No achievement mapping for this core | No server target |
| [`desmume`](Core-desmume.md) | Alternative | No achievement mapping for this core | No server target |

These are server mappings, not a guarantee that two clients can exchange a save. [Test a restore](Saves-and-Accounts.md) before switching cores.

[Controls](Controls.md) · [Player menu](Player-Menu.md) · [Help with files](Library-and-Media.md)
