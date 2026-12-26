# Sega Genesis / Mega Drive

[Systems](Systems.md) · [Cores](Cores.md) · [Client matrix](Client-Core-Matrix.md) · [Troubleshooting](Troubleshooting.md)

| Beta 1 | Web |
| --- | --- |
| System ID | `segaMD` |
| Default core | [`genesis_plus_gx`](Core-genesis_plus_gx.md) |
| Playback | Sonic the Hedgehog reached the title screen. [Public Beta 1 test](Release-Status.md). |
| RetroAchievements | [`genesis-plus-gx-ra-casual`](Core-genesis-plus-gx-ra-casual.md) · [Web support](Web-Achievements.md) |
| Cloud saves | Server mapping: `battery` / `.srm` |
| Cheats | Check the [game version and mode](Achievements-and-Cheats.md). No title-specific result claimed. |
| Maximum players | Not verified for this build. |

## Files and setup

Default container path: `/roms/segaMD`. Registered scan extensions: `.md`, `.gen`, `.bin`, `.zip`. These extensions are scanner metadata, not a promise that every archive or disc layout boots.

| System file | Requirement | Purpose |
| --- | --- | --- |
| `bios_MD.bin` | Optional | MegaDrive TMSS startup ROM |

Supply your own authorized files through [BIOS and firmware](BIOS-and-Firmware.md). Check [library formats](Library-and-Media.md) before scanning a disc or multi-file game.

## Core choices

| Core | Role | RetroAchievements | Cloud-save mapping |
| --- | --- | --- | --- |
| [`genesis_plus_gx`](Core-genesis_plus_gx.md) | Default | No achievement mapping for this core | Server mapping: `battery` / `.srm` |
| [`genesis_plus_gx_wide`](Core-genesis_plus_gx_wide.md) | Alternative | No achievement mapping for this core | No server target |
| [`picodrive`](Core-picodrive.md) | Alternative | No achievement mapping for this core | No server target |
| [`clownmdemu`](Core-clownmdemu.md) | Alternative | No achievement mapping for this core | No server target |
| [`genesis-plus-gx-ra-casual`](Core-genesis-plus-gx-ra-casual.md) | Achievement variant | Qualified Web core | Server mapping: `battery` / `.srm` |

These are server mappings, not a guarantee that two clients can exchange a save. [Test a restore](Saves-and-Accounts.md) before switching cores.

[Controls](Controls.md) · [Player menu](Player-Menu.md) · [Help with files](Library-and-Media.md)
