# NEC SuperGrafx

[Systems](Systems.md) · [Cores](Cores.md) · [Client matrix](Client-Core-Matrix.md) · [Troubleshooting](Troubleshooting.md)

| Player | Web Player |
| --- | --- |
| System ID | `supergrafx` |
| Default core | [`mednafen_pce`](Core-mednafen_pce.md) |
| Playback | Use the [Web Player](Frontend.md) in a desktop browser. |
| RetroAchievements | [`mednafen_supergrafx-ra-casual`](Core-mednafen_supergrafx-ra-casual.md) · [Web support](Web-Achievements.md) · 1941: Counter Attack: award recorded. Other titles need their own checks. |
| Cloud saves | Server mapping: `battery` / `.srm` |
| Cheats | Check the [game version and mode](Achievements-and-Cheats.md). |
| Maximum players | Check the game and [controller setup](Controls.md). |

## Files and setup

Default container path: `/roms/supergrafx`. File types the scanner recognizes: `.pce`, `.zip`, `.7z`.

| System file | Requirement | Purpose |
| --- | --- | --- |
| None listed | — | Check the requirements of your chosen emulator. |

Supply your own authorized files through [BIOS and firmware](BIOS-and-Firmware.md). Check [library formats](Library-and-Media.md) before scanning a disc or multi-file game.

## Core choices

| Core | Role | RetroAchievements | Cloud-save mapping |
| --- | --- | --- | --- |
| [`mednafen_pce`](Core-mednafen_pce.md) | Default | No achievement mapping for this core | Server mapping: `battery` / `.srm` |
| [`geargrafx`](Core-geargrafx.md) | Alternative | No achievement mapping for this core | Server mapping: `battery` / `.srm` |
| [`mednafen_supergrafx-ra-casual`](Core-mednafen_supergrafx-ra-casual.md) | Achievement variant | Qualified Web core · 1941: Counter Attack: award recorded. Other titles need their own checks. | No server target |

Save formats can differ between emulators. [Back up your saves](Saves-and-Accounts.md) before switching cores.

[Controls](Controls.md) · [Player menu](Player-Menu.md) · [Help with files](Library-and-Media.md)
