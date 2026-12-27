# Sega CD

[Systems](Systems.md) · [Cores](Cores.md) · [Client matrix](Client-Core-Matrix.md) · [Troubleshooting](Troubleshooting.md)

| Player | Web Player |
| --- | --- |
| System ID | `segaCD` |
| Default core | [`picodrive`](Core-picodrive.md) |
| Playback | Use the [Web Player](Frontend.md) in a desktop browser. |
| RetroAchievements | [`genesis-plus-gx-ra-casual`](Core-genesis-plus-gx-ra-casual.md) · [Web support](Web-Achievements.md) |
| Cloud saves | Server mapping: `battery` / `.srm` |
| Cheats | Check the [game version and mode](Achievements-and-Cheats.md). |
| Maximum players | Check the game and [controller setup](Controls.md). |

## Files and setup

Default container path: `/roms/segaCD`. File types the scanner recognizes: `.chd`, `.cue`, `.bin`, `.iso`, `.zip`, `.7z`, `.ccd`, `.toc`, `.m3u`.

| System file | Requirement | Purpose |
| --- | --- | --- |
| `bios_CD_E.bin` | Required | MegaCD EU BIOS |
| `bios_CD_U.bin` | Required | SegaCD US BIOS |
| `bios_CD_J.bin` | Required | MegaCD JP BIOS |

Supply your own authorized files through [BIOS and firmware](BIOS-and-Firmware.md). Check [library formats](Library-and-Media.md) before scanning a disc or multi-file game.

## Core choices

| Core | Role | RetroAchievements | Cloud-save mapping |
| --- | --- | --- | --- |
| [`picodrive`](Core-picodrive.md) | Default | No achievement mapping for this core | Server mapping: `battery` / `.srm` |
| [`genesis_plus_gx`](Core-genesis_plus_gx.md) | Alternative | No achievement mapping for this core | No server target |
| [`genesis_plus_gx_wide`](Core-genesis_plus_gx_wide.md) | Alternative | No achievement mapping for this core | No server target |
| [`clownmdemu`](Core-clownmdemu.md) | Alternative | No achievement mapping for this core | No server target |
| [`genesis-plus-gx-ra-casual`](Core-genesis-plus-gx-ra-casual.md) | Achievement variant | Qualified Web core | Server mapping: `battery` / `.srm` |

Save formats can differ between emulators. [Back up your saves](Saves-and-Accounts.md) before switching cores.

[Controls](Controls.md) · [Player menu](Player-Menu.md) · [Help with files](Library-and-Media.md)
