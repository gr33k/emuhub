# Amiga

[Systems](Systems.md) · [Cores](Cores.md) · [Client matrix](Client-Core-Matrix.md) · [Troubleshooting](Troubleshooting.md)

| Beta 1 | Web |
| --- | --- |
| System ID | `amiga` |
| Default core | [`puae`](Core-puae.md) |
| Playback | Not in the four-game public installation check. |
| RetroAchievements | No Web achievement support listed |
| Cloud saves | No server target listed for this system/core |
| Cheats | Check the [game version and mode](Achievements-and-Cheats.md). No title-specific result claimed. |
| Maximum players | Not verified for this build. |

Earlier result: main menu / input pending. [Historical tests](Web-Qualification.md) are separate from the public Beta 1 install.

## Files and setup

Default container path: `/roms/amiga`. Registered scan extensions: `.adf`, `.ipf`, `.hdf`, `.zip`. These extensions are scanner metadata, not a promise that every archive or disc layout boots.

| System file | Requirement | Purpose |
| --- | --- | --- |
| `kick34005.A500` | Required | Kickstart v1.3 rev 34.005 |
| `kick33180.A500` | Optional | Kickstart v1.2 rev 33.180 |
| `kick37175.A500` | Optional | Kickstart v2.04 rev 37.175 |
| `kick40063.A600` | Optional | Kickstart v3.1 rev 40.063 |
| `kick40068.A1200` | Optional | Kickstart v3.1 rev 40.068 |

Supply your own authorized files through [BIOS and firmware](BIOS-and-Firmware.md). Check [library formats](Library-and-Media.md) before scanning a disc or multi-file game.

## Core choices

| Core | Role | RetroAchievements | Cloud-save mapping |
| --- | --- | --- | --- |
| [`puae`](Core-puae.md) | Default | No achievement mapping for this core | No server target |

These are server mappings, not a guarantee that two clients can exchange a save. [Test a restore](Saves-and-Accounts.md) before switching cores.

[Controls](Controls.md) · [Player menu](Player-Menu.md) · [Help with files](Library-and-Media.md)
