# SNES

[Systems](Systems.md) · [Cores](Cores.md) · [Client matrix](Client-Core-Matrix.md) · [Troubleshooting](Troubleshooting.md)

| Beta 2 | Web |
| --- | --- |
| System ID | `snes` |
| Default core | [`snes9x`](Core-snes9x.md) |
| Playback | Super Mario World reached the title screen. [Public Beta 2 test](Release-Status.md). |
| RetroAchievements | [`snes9x-ra-casual`](Core-snes9x-ra-casual.md) · [Web support](Web-Achievements.md) |
| Cloud saves | Server mapping: `battery` / `.srm` |
| Cheats | Check the [game version and mode](Achievements-and-Cheats.md). No title-specific result claimed. |
| Maximum players | Not verified for this build. |

## Files and setup

Default container path: `/roms/snes`. Registered scan extensions: `.smc`, `.sfc`, `.zip`. These extensions are scanner metadata, not a promise that every archive or disc layout boots.

| System file | Requirement | Purpose |
| --- | --- | --- |
| None in the registry | — | Native providers may have additional requirements. |

Supply your own authorized files through [BIOS and firmware](BIOS-and-Firmware.md). Check [library formats](Library-and-Media.md) before scanning a disc or multi-file game.

## Core choices

| Core | Role | RetroAchievements | Cloud-save mapping |
| --- | --- | --- | --- |
| [`snes9x`](Core-snes9x.md) | Default | No achievement mapping for this core | Server mapping: `battery` / `.srm` |
| [`bsnes`](Core-bsnes.md) | Alternative | No achievement mapping for this core | No server target |
| [`snes9x2002`](Core-snes9x2002.md) | Alternative | No achievement mapping for this core | No server target |
| [`snes9x2005`](Core-snes9x2005.md) | Alternative | No achievement mapping for this core | No server target |
| [`snes9x2010`](Core-snes9x2010.md) | Alternative | No achievement mapping for this core | No server target |
| [`snes9x-ra-casual`](Core-snes9x-ra-casual.md) | Achievement variant | Qualified Web core | Server mapping: `battery` / `.srm` |

These are server mappings, not a guarantee that two clients can exchange a save. [Test a restore](Saves-and-Accounts.md) before switching cores.

[Controls](Controls.md) · [Player menu](Player-Menu.md) · [Help with files](Library-and-Media.md)
