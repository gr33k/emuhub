# Wolfenstein 3D

[Systems](Systems.md) · [Cores](Cores.md) · [Client matrix](Client-Core-Matrix.md) · [Troubleshooting](Troubleshooting.md)

| Beta 1 | Web |
| --- | --- |
| System ID | `wolf3d` |
| Default core | [`ecwolf`](Core-ecwolf.md) |
| Playback | Not in the four-game public installation check. |
| RetroAchievements | No Web achievement support listed |
| Cloud saves | No server target listed for this system/core |
| Cheats | Check the [game version and mode](Achievements-and-Cheats.md). No title-specific result claimed. |
| Maximum players | Not verified for this build. |

Earlier result: start / move / fire pass. [Historical tests](Web-Qualification.md) are separate from the public Beta 1 install.

## Files and setup

Default container path: `/roms/wolf3d`. Registered scan extensions: `.wl6`, `.sod`, `.sdm`, `.wl1`, `.zip`. These extensions are scanner metadata, not a promise that every archive or disc layout boots.

| System file | Requirement | Purpose |
| --- | --- | --- |
| `ecwolf.pk3` | Required | ECWolf engine data |

Supply your own authorized files through [BIOS and firmware](BIOS-and-Firmware.md). Check [library formats](Library-and-Media.md) before scanning a disc or multi-file game.

## Core choices

| Core | Role | RetroAchievements | Cloud-save mapping |
| --- | --- | --- | --- |
| [`ecwolf`](Core-ecwolf.md) | Default | No achievement mapping for this core | No server target |

These are server mappings, not a guarantee that two clients can exchange a save. [Test a restore](Saves-and-Accounts.md) before switching cores.

[Controls](Controls.md) · [Player menu](Player-Menu.md) · [Help with files](Library-and-Media.md)
