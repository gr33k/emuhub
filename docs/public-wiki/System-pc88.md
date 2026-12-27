# NEC PC-8801

[Systems](Systems.md) · [Cores](Cores.md) · [Client matrix](Client-Core-Matrix.md) · [Troubleshooting](Troubleshooting.md)

| Player | Web Player |
| --- | --- |
| System ID | `pc88` |
| Default core | [`quasi88`](Core-quasi88.md) |
| Playback | Use the [Web Player](Frontend.md) in a desktop browser. |
| RetroAchievements | [`quasi88-ra-casual`](Core-quasi88-ra-casual.md) · [Web support](Web-Achievements.md) |
| Cloud saves | Server mapping: `state` / `.state` |
| Cheats | Check the [game version and mode](Achievements-and-Cheats.md). |
| Maximum players | Check the game and [controller setup](Controls.md). |

[Browser compatibility history](Web-Qualification.md)

## Files and setup

Default container path: `/roms/pc88`. File types the scanner recognizes: `.d88`, `.t88`, `.zip`.

| System file | Requirement | Purpose |
| --- | --- | --- |
| `n88.rom` | Required | PC-8801 N88-BASIC ROM |

Supply your own authorized files through [BIOS and firmware](BIOS-and-Firmware.md). Check [library formats](Library-and-Media.md) before scanning a disc or multi-file game.

## Core choices

| Core | Role | RetroAchievements | Cloud-save mapping |
| --- | --- | --- | --- |
| [`quasi88`](Core-quasi88.md) | Default | No achievement mapping for this core | Server mapping: `state` / `.state` |
| [`quasi88-ra-casual`](Core-quasi88-ra-casual.md) | Achievement variant | Qualified Web core | Server mapping: `state` / `.state` |

Save formats can differ between emulators. [Back up your saves](Saves-and-Accounts.md) before switching cores.

[Controls](Controls.md) · [Player menu](Player-Menu.md) · [Help with files](Library-and-Media.md)
