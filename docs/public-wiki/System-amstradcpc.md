# Amstrad CPC

[Systems](Systems.md) · [Cores](Cores.md) · [Client matrix](Client-Core-Matrix.md) · [Troubleshooting](Troubleshooting.md)

| Player | Web Player |
| --- | --- |
| System ID | `amstradcpc` |
| Default core | [`cap32`](Core-cap32.md) |
| Playback | Use the [Web Player](Frontend.md) in a desktop browser. |
| RetroAchievements | [`cap32-ra-casual`](Core-cap32-ra-casual.md) · [Web support](Web-Achievements.md) |
| Cloud saves | Server mapping: `state` / `.state` |
| Cheats | Check the [game version and mode](Achievements-and-Cheats.md). |
| Maximum players | Check the game and [controller setup](Controls.md). |

[Browser compatibility history](Web-Qualification.md)

## Files and setup

Default container path: `/roms/amstradcpc`. File types the scanner recognizes: `.dsk`, `.sna`, `.kcr`, `.cpr`, `.tap`, `.cdt`, `.voc`, `.m3u`.

| System file | Requirement | Purpose |
| --- | --- | --- |
| None listed | — | Check the requirements of your chosen emulator. |

Supply your own authorized files through [BIOS and firmware](BIOS-and-Firmware.md). Check [library formats](Library-and-Media.md) before scanning a disc or multi-file game.

## Core choices

| Core | Role | RetroAchievements | Cloud-save mapping |
| --- | --- | --- | --- |
| [`cap32`](Core-cap32.md) | Default | No achievement mapping for this core | Server mapping: `state` / `.state` |
| [`crocods`](Core-crocods.md) | Alternative | No achievement mapping for this core | No server target |
| [`cap32-ra-casual`](Core-cap32-ra-casual.md) | Achievement variant | Qualified Web core | Server mapping: `state` / `.state` |

Save formats can differ between emulators. [Back up your saves](Saves-and-Accounts.md) before switching cores.

[Controls](Controls.md) · [Player menu](Player-Menu.md) · [Help with files](Library-and-Media.md)
