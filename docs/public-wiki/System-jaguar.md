# Atari Jaguar

[Systems](Systems.md) · [Cores](Cores.md) · [Client matrix](Client-Core-Matrix.md) · [Troubleshooting](Troubleshooting.md)

| Player | Web Player |
| --- | --- |
| System ID | `jaguar` |
| Default core | [`virtualjaguar`](Core-virtualjaguar.md) |
| Playback | Use the [Web Player](Frontend.md) in a desktop browser. |
| RetroAchievements | [`virtualjaguar-ra-casual`](Core-virtualjaguar-ra-casual.md) · [Web support](Web-Achievements.md) |
| Cloud saves | Server mapping: `battery` / `.srm` |
| Cheats | Check the [game version and mode](Achievements-and-Cheats.md). |
| Maximum players | Check the game and [controller setup](Controls.md). |

## Files and setup

Default container path: `/roms/jaguar`. File types the scanner recognizes: `.j64`, `.jag`, `.zip`.

| System file | Requirement | Purpose |
| --- | --- | --- |
| `[BIOS] Atari Jaguar (World).j64` | Optional | Atari Jaguar BIOS (optional) |

Supply your own authorized files through [BIOS and firmware](BIOS-and-Firmware.md). Check [library formats](Library-and-Media.md) before scanning a disc or multi-file game.

## Core choices

| Core | Role | RetroAchievements | Cloud-save mapping |
| --- | --- | --- | --- |
| [`virtualjaguar`](Core-virtualjaguar.md) | Default | No achievement mapping for this core | Server mapping: `battery` / `.srm` |
| [`virtualjaguar-ra-casual`](Core-virtualjaguar-ra-casual.md) | Achievement variant | Qualified Web core | Server mapping: `battery` / `.srm` |

Save formats can differ between emulators. [Back up your saves](Saves-and-Accounts.md) before switching cores.

[Controls](Controls.md) · [Player menu](Player-Menu.md) · [Help with files](Library-and-Media.md)
