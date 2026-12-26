# Game Boy

[Systems](Systems.md) · [Cores](Cores.md) · [Client matrix](Client-Core-Matrix.md) · [Troubleshooting](Troubleshooting.md)

| Beta 1 | Web |
| --- | --- |
| System ID | `gb` |
| Default core | [`gambatte`](Core-gambatte.md) |
| Playback | Tetris reached the copyright screen. [Public Beta 1 test](Release-Status.md). |
| RetroAchievements | [`gambatte-ra-casual`](Core-gambatte-ra-casual.md) · [Web support](Web-Achievements.md) |
| Cloud saves | Server mapping: `battery` / `.srm` |
| Cheats | Check the [game version and mode](Achievements-and-Cheats.md). No title-specific result claimed. |
| Maximum players | Not verified for this build. |

## Files and setup

Default container path: `/roms/gb`. Registered scan extensions: `.gb`, `.zip`. These extensions are scanner metadata, not a promise that every archive or disc layout boots.

| System file | Requirement | Purpose |
| --- | --- | --- |
| `gb_bios.bin` | Optional | Game Boy BIOS |

Supply your own authorized files through [BIOS and firmware](BIOS-and-Firmware.md). Check [library formats](Library-and-Media.md) before scanning a disc or multi-file game.

## Core choices

| Core | Role | RetroAchievements | Cloud-save mapping |
| --- | --- | --- | --- |
| [`gambatte`](Core-gambatte.md) | Default | No achievement mapping for this core | Server mapping: `battery` / `.srm` |
| [`DoubleCherryGB`](Core-DoubleCherryGB.md) | Alternative | No achievement mapping for this core | No server target |
| [`tgbdual`](Core-tgbdual.md) | Alternative | No achievement mapping for this core | No server target |
| [`gearboy`](Core-gearboy.md) | Alternative | No achievement mapping for this core | No server target |
| [`gambatte-ra-casual`](Core-gambatte-ra-casual.md) | Achievement variant | Qualified Web core | Server mapping: `battery` / `.srm` |

These are server mappings, not a guarantee that two clients can exchange a save. [Test a restore](Saves-and-Accounts.md) before switching cores.

[Controls](Controls.md) · [Player menu](Player-Menu.md) · [Help with files](Library-and-Media.md)
