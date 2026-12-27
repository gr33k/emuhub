# Amiga

[Systems](Systems.md) · [Cores](Cores.md) · [Client matrix](Client-Core-Matrix.md) · [Troubleshooting](Troubleshooting.md)

| Player | Web Player |
| --- | --- |
| System ID | `amiga` |
| Default core | [`puae`](Core-puae.md) |
| Playback | Use the [Web Player](Frontend.md) in a desktop browser. |
| RetroAchievements | No Web achievement support listed |
| Cloud saves | No server target listed for this system/core |
| Cheats | Check the [game version and mode](Achievements-and-Cheats.md). |
| Maximum players | Check the game and [controller setup](Controls.md). |

[Browser compatibility history](Web-Qualification.md)

## Files and setup

Default container path: `/roms/amiga`. File types the scanner recognizes: `.adf`, `.ipf`, `.hdf`, `.zip`.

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

Save formats can differ between emulators. [Back up your saves](Saves-and-Accounts.md) before switching cores.

[Controls](Controls.md) · [Player menu](Player-Menu.md) · [Help with files](Library-and-Media.md)
