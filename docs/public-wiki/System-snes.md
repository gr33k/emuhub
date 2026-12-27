# SNES

[Systems](Systems.md) · [Cores](Cores.md) · [Client matrix](Client-Core-Matrix.md) · [Troubleshooting](Troubleshooting.md)

| Player | Web Player |
| --- | --- |
| System ID | `snes` |
| Default core | [`snes9x`](Core-snes9x.md) |
| Playback | Use the [Web Player](Frontend.md) in a desktop browser. |
| RetroAchievements | [`snes9x-ra-casual`](Core-snes9x-ra-casual.md) · [Web support](Web-Achievements.md) |
| Cloud saves | Server mapping: `battery` / `.srm` |
| Cheats | Check the [game version and mode](Achievements-and-Cheats.md). |
| Maximum players | Check the game and [controller setup](Controls.md). |

## Files and setup

Default container path: `/roms/snes`. File types the scanner recognizes: `.smc`, `.sfc`, `.zip`.

| System file | Requirement | Purpose |
| --- | --- | --- |
| None listed | — | Check the requirements of your chosen emulator. |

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

Save formats can differ between emulators. [Back up your saves](Saves-and-Accounts.md) before switching cores.

[Controls](Controls.md) · [Player menu](Player-Menu.md) · [Help with files](Library-and-Media.md)
