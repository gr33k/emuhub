# PC-FX

[Systems](Systems.md) · [Cores](Cores.md) · [Client matrix](Client-Core-Matrix.md) · [Troubleshooting](Troubleshooting.md)

| Player | Web Player |
| --- | --- |
| System ID | `pcfx` |
| Default core | [`mednafen_pcfx`](Core-mednafen_pcfx.md) |
| Playback | Use the [Web Player](Frontend.md) in a desktop browser. |
| RetroAchievements | [`mednafen_pcfx-ra-casual`](Core-mednafen_pcfx-ra-casual.md) · [Web support](Web-Achievements.md) |
| Cloud saves | Server mapping: `battery` / `.srm` |
| Cheats | Check the [game version and mode](Achievements-and-Cheats.md). |
| Maximum players | Check the game and [controller setup](Controls.md). |

## Files and setup

Default container path: `/roms/pcfx`. File types the scanner recognizes: `.chd`, `.cue`, `.iso`.

| System file | Requirement | Purpose |
| --- | --- | --- |
| `pcfx.rom` | Required | PC-FX BIOS |

Supply your own authorized files through [BIOS and firmware](BIOS-and-Firmware.md). Check [library formats](Library-and-Media.md) before scanning a disc or multi-file game.

## Core choices

| Core | Role | RetroAchievements | Cloud-save mapping |
| --- | --- | --- | --- |
| [`mednafen_pcfx`](Core-mednafen_pcfx.md) | Default | No achievement mapping for this core | Server mapping: `battery` / `.srm` |
| [`mednafen_pcfx-ra-casual`](Core-mednafen_pcfx-ra-casual.md) | Achievement variant | Qualified Web core | Server mapping: `battery` / `.srm` |

Save formats can differ between emulators. [Back up your saves](Saves-and-Accounts.md) before switching cores.

[Controls](Controls.md) · [Player menu](Player-Menu.md) · [Help with files](Library-and-Media.md)
