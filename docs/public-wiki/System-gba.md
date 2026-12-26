# Game Boy Advance

[Systems](Systems.md) · [Cores](Cores.md) · [Client matrix](Client-Core-Matrix.md) · [Troubleshooting](Troubleshooting.md)

| Beta 1 | Web |
| --- | --- |
| System ID | `gba` |
| Default core | [`mgba`](Core-mgba.md) |
| Playback | Not in the four-game public installation check. |
| RetroAchievements | [`mgba-ra-casual`](Core-mgba-ra-casual.md) · [Web support](Web-Achievements.md) |
| Cloud saves | Server mapping: `battery` / `.srm` |
| Cheats | Check the [game version and mode](Achievements-and-Cheats.md). No title-specific result claimed. |
| Maximum players | Not verified for this build. |

## Files and setup

Default container path: `/roms/gba`. Registered scan extensions: `.gba`, `.zip`. These extensions are scanner metadata, not a promise that every archive or disc layout boots.

| System file | Requirement | Purpose |
| --- | --- | --- |
| `gb_bios.bin` | Optional | Game Boy BIOS |
| `gbc_bios.bin` | Optional | Game Boy Color BIOS |
| `gba_bios.bin` | Optional | Game Boy Advance BIOS |
| `sgb_bios.bin` | Optional | Super Game Boy BIOS |

Supply your own authorized files through [BIOS and firmware](BIOS-and-Firmware.md). Check [library formats](Library-and-Media.md) before scanning a disc or multi-file game.

## Core choices

| Core | Role | RetroAchievements | Cloud-save mapping |
| --- | --- | --- | --- |
| [`mgba`](Core-mgba.md) | Default | No achievement mapping for this core | Server mapping: `battery` / `.srm` |
| [`vba_next`](Core-vba_next.md) | Alternative | No achievement mapping for this core | No server target |
| [`mgba-ra-casual`](Core-mgba-ra-casual.md) | Achievement variant | Qualified Web core | Server mapping: `battery` / `.srm` |

These are server mappings, not a guarantee that two clients can exchange a save. [Test a restore](Saves-and-Accounts.md) before switching cores.

[Controls](Controls.md) · [Player menu](Player-Menu.md) · [Help with files](Library-and-Media.md)
