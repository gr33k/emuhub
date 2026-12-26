# DOS

[Systems](Systems.md) · [Cores](Cores.md) · [Client matrix](Client-Core-Matrix.md) · [Troubleshooting](Troubleshooting.md)

| Beta 1 | Web |
| --- | --- |
| System ID | `dos` |
| Default core | [`dosbox_pure`](Core-dosbox_pure.md) |
| Playback | Not in the four-game public installation check. |
| RetroAchievements | No Web achievement support listed |
| Cloud saves | No server target listed for this system/core |
| Cheats | Check the [game version and mode](Achievements-and-Cheats.md). No title-specific result claimed. |
| Maximum players | Not verified for this build. |

## Files and setup

Default container path: `/roms/dos`. Registered scan extensions: `.zip`, `.dosz`, `.exe`, `.com`, `.bat`. These extensions are scanner metadata, not a promise that every archive or disc layout boots.

| System file | Requirement | Purpose |
| --- | --- | --- |
| `MT32_CONTROL.ROM` | Optional | Roland MT-32 Control ROM |
| `MT32_PCM.ROM` | Optional | Roland MT-32 PCM ROM |
| `ULTRASND.zip` | Optional | Gravis Ultrasound support pack (ULTRASND directory zip) |

Supply your own authorized files through [BIOS and firmware](BIOS-and-Firmware.md). Check [library formats](Library-and-Media.md) before scanning a disc or multi-file game.

## Core choices

| Core | Role | RetroAchievements | Cloud-save mapping |
| --- | --- | --- | --- |
| [`dosbox_pure`](Core-dosbox_pure.md) | Default | No achievement mapping for this core | No server target |
| [`dosbox_core`](Core-dosbox_core.md) | Alternative | No achievement mapping for this core | No server target |

These are server mappings, not a guarantee that two clients can exchange a save. [Test a restore](Saves-and-Accounts.md) before switching cores.

[Controls](Controls.md) · [Player menu](Player-Menu.md) · [Help with files](Library-and-Media.md)
