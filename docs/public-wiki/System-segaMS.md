# Sega Master System

[Systems](Systems.md) · [Cores](Cores.md) · [Client matrix](Client-Core-Matrix.md) · [Troubleshooting](Troubleshooting.md)

| Player | Web Player |
| --- | --- |
| System ID | `segaMS` |
| Default core | [`smsplus`](Core-smsplus.md) |
| Playback | Use the [Web Player](Frontend.md) in a desktop browser. |
| RetroAchievements | [`genesis-plus-gx-ra-casual`](Core-genesis-plus-gx-ra-casual.md) · [Web support](Web-Achievements.md) |
| Cloud saves | Server mapping: `battery` / `.srm` |
| Cheats | Check the [game version and mode](Achievements-and-Cheats.md). |
| Maximum players | Check the game and [controller setup](Controls.md). |

## Files and setup

Default container path: `/roms/segaMS`. File types the scanner recognizes: `.sms`, `.zip`.

| System file | Requirement | Purpose |
| --- | --- | --- |
| None listed | — | Check the requirements of your chosen emulator. |

Supply your own authorized files through [BIOS and firmware](BIOS-and-Firmware.md). Check [library formats](Library-and-Media.md) before scanning a disc or multi-file game.

## Core choices

| Core | Role | RetroAchievements | Cloud-save mapping |
| --- | --- | --- | --- |
| [`smsplus`](Core-smsplus.md) | Default | No achievement mapping for this core | Server mapping: `battery` / `.srm` |
| [`genesis_plus_gx`](Core-genesis_plus_gx.md) | Alternative | No achievement mapping for this core | Server mapping: `battery` / `.srm` |
| [`genesis_plus_gx_wide`](Core-genesis_plus_gx_wide.md) | Alternative | No achievement mapping for this core | No server target |
| [`gearsystem`](Core-gearsystem.md) | Alternative | No achievement mapping for this core | No server target |
| [`genesis-plus-gx-ra-casual`](Core-genesis-plus-gx-ra-casual.md) | Achievement variant | Qualified Web core | Server mapping: `battery` / `.srm` |

Save formats can differ between emulators. [Back up your saves](Saves-and-Accounts.md) before switching cores.

[Controls](Controls.md) · [Player menu](Player-Menu.md) · [Help with files](Library-and-Media.md)
