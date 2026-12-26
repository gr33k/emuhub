# Fairchild Channel F

[Systems](Systems.md) · [Cores](Cores.md) · [Client matrix](Client-Core-Matrix.md) · [Troubleshooting](Troubleshooting.md)

| Beta 1 | Web |
| --- | --- |
| System ID | `channelf` |
| Default core | [`freechaf`](Core-freechaf.md) |
| Playback | Not in the four-game public installation check. |
| RetroAchievements | [`freechaf-ra-casual`](Core-freechaf-ra-casual.md) · [Web support](Web-Achievements.md) |
| Cloud saves | Server mapping: `battery` / `.srm` |
| Cheats | Check the [game version and mode](Achievements-and-Cheats.md). No title-specific result claimed. |
| Maximum players | Not verified for this build. |

## Files and setup

Default container path: `/roms/channelf`. Registered scan extensions: `.bin`, `.chf`, `.zip`. These extensions are scanner metadata, not a promise that every archive or disc layout boots.

| System file | Requirement | Purpose |
| --- | --- | --- |
| `sl31253.bin` | Required | Channel F BIOS (SL31253) |
| `sl31254.bin` | Required | Channel F BIOS (SL31254) |

Supply your own authorized files through [BIOS and firmware](BIOS-and-Firmware.md). Check [library formats](Library-and-Media.md) before scanning a disc or multi-file game.

## Core choices

| Core | Role | RetroAchievements | Cloud-save mapping |
| --- | --- | --- | --- |
| [`freechaf`](Core-freechaf.md) | Default | No achievement mapping for this core | Server mapping: `battery` / `.srm` |
| [`freechaf-ra-casual`](Core-freechaf-ra-casual.md) | Achievement variant | Qualified Web core | Server mapping: `battery` / `.srm` |

These are server mappings, not a guarantee that two clients can exchange a save. [Test a restore](Saves-and-Accounts.md) before switching cores.

[Controls](Controls.md) · [Player menu](Player-Menu.md) · [Help with files](Library-and-Media.md)
