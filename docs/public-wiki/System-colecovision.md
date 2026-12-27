# ColecoVision

[Systems](Systems.md) · [Cores](Cores.md) · [Client matrix](Client-Core-Matrix.md) · [Troubleshooting](Troubleshooting.md)

| Player | Web Player |
| --- | --- |
| System ID | `colecovision` |
| Default core | [`gearcoleco`](Core-gearcoleco.md) |
| Playback | Use the [Web Player](Frontend.md) in a desktop browser. |
| RetroAchievements | [`gearcoleco-ra-casual`](Core-gearcoleco-ra-casual.md) · [Web support](Web-Achievements.md) · Donkey Kong Jr.: achievement set and moving gameplay observed. Set recognition alone does not establish an award. |
| Cloud saves | Server mapping: `state` / `.state` |
| Cheats | Check the [game version and mode](Achievements-and-Cheats.md). |
| Maximum players | Check the game and [controller setup](Controls.md). |

## Files and setup

Default container path: `/roms/colecovision`. File types the scanner recognizes: `.col`, `.bin`, `.zip`.

| System file | Requirement | Purpose |
| --- | --- | --- |
| `colecovision.rom` | Required | ColecoVision BIOS |

Supply your own authorized files through [BIOS and firmware](BIOS-and-Firmware.md). Check [library formats](Library-and-Media.md) before scanning a disc or multi-file game.

## Core choices

| Core | Role | RetroAchievements | Cloud-save mapping |
| --- | --- | --- | --- |
| [`gearcoleco`](Core-gearcoleco.md) | Default | No achievement mapping for this core | Server mapping: `state` / `.state` |
| [`gearcoleco-ra-casual`](Core-gearcoleco-ra-casual.md) | Achievement variant | Qualified Web core · Donkey Kong Jr.: achievement set and moving gameplay observed. Set recognition alone does not establish an award. | No server target |

Save formats can differ between emulators. [Back up your saves](Saves-and-Accounts.md) before switching cores.

[Controls](Controls.md) · [Player menu](Player-Menu.md) · [Help with files](Library-and-Media.md)
