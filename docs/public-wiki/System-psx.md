# PlayStation

[Systems](Systems.md) · [Cores](Cores.md) · [Client matrix](Client-Core-Matrix.md) · [Troubleshooting](Troubleshooting.md)

| Player | Web Player |
| --- | --- |
| System ID | `psx` |
| Default core | [`pcsx_rearmed`](Core-pcsx_rearmed.md) |
| Playback | Use the [Web Player](Frontend.md) in a desktop browser. |
| RetroAchievements | [`beetle-psx-ra-casual`](Core-beetle-psx-ra-casual.md) · [Web support](Web-Achievements.md) |
| Cloud saves | Server mapping: `battery` / `.srm` |
| Cheats | Check the [game version and mode](Achievements-and-Cheats.md). |
| Maximum players | Check the game and [controller setup](Controls.md). |

## Files and setup

Default container path: `/roms/psx`. File types the scanner recognizes: `.chd`, `.cue`, `.bin`, `.pbp`, `.iso`.

| System file | Requirement | Purpose |
| --- | --- | --- |
| `scph5500.bin` | Required | PS1 JP BIOS |
| `scph5501.bin` | Required | PS1 US BIOS |
| `scph5502.bin` | Required | PS1 EU BIOS |
| `scph1001.bin` | Optional | PS1 v2.0 BIOS |
| `scph101.bin` | Optional | PS1 v4.4 BIOS |
| `scph7001.bin` | Optional | PS1 v4.1 BIOS |

Supply your own authorized files through [BIOS and firmware](BIOS-and-Firmware.md). Check [library formats](Library-and-Media.md) before scanning a disc or multi-file game.

## Core choices

| Core | Role | RetroAchievements | Cloud-save mapping |
| --- | --- | --- | --- |
| [`pcsx_rearmed`](Core-pcsx_rearmed.md) | Default | No achievement mapping for this core | No server target |
| [`mednafen_psx_hw`](Core-mednafen_psx_hw.md) | Alternative | No achievement mapping for this core | Server mapping: `battery` / `.srm` |
| [`beetle-psx-ra-casual`](Core-beetle-psx-ra-casual.md) | Achievement variant | Qualified Web core | Server mapping: `battery` / `.srm` |

Save formats can differ between emulators. [Back up your saves](Saves-and-Accounts.md) before switching cores.

[Controls](Controls.md) · [Player menu](Player-Menu.md) · [Help with files](Library-and-Media.md)
