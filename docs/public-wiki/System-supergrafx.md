# NEC SuperGrafx

[Systems](Systems.md) · [Cores](Cores.md) · [Client matrix](Client-Core-Matrix.md) · [Troubleshooting](Troubleshooting.md)

| Beta 1 | Web |
| --- | --- |
| System ID | `supergrafx` |
| Default core | [`mednafen_pce`](Core-mednafen_pce.md) |
| Playback | Not in the four-game public installation check. |
| RetroAchievements | [`mednafen_supergrafx-ra-casual`](Core-mednafen_supergrafx-ra-casual.md) · [Web support](Web-Achievements.md) · 1941: Counter Attack: award recorded. Other titles need their own checks. |
| Cloud saves | Server mapping: `battery` / `.srm` |
| Cheats | Check the [game version and mode](Achievements-and-Cheats.md). No title-specific result claimed. |
| Maximum players | Not verified for this build. |

## Files and setup

Default container path: `/roms/supergrafx`. Registered scan extensions: `.pce`, `.zip`, `.7z`. These extensions are scanner metadata, not a promise that every archive or disc layout boots.

| System file | Requirement | Purpose |
| --- | --- | --- |
| None in the registry | — | Native providers may have additional requirements. |

Supply your own authorized files through [BIOS and firmware](BIOS-and-Firmware.md). Check [library formats](Library-and-Media.md) before scanning a disc or multi-file game.

## Core choices

| Core | Role | RetroAchievements | Cloud-save mapping |
| --- | --- | --- | --- |
| [`mednafen_pce`](Core-mednafen_pce.md) | Default | No achievement mapping for this core | Server mapping: `battery` / `.srm` |
| [`geargrafx`](Core-geargrafx.md) | Alternative | No achievement mapping for this core | Server mapping: `battery` / `.srm` |
| [`mednafen_supergrafx-ra-casual`](Core-mednafen_supergrafx-ra-casual.md) | Achievement variant | Qualified Web core · 1941: Counter Attack: award recorded. Other titles need their own checks. | No server target |

These are server mappings, not a guarantee that two clients can exchange a save. [Test a restore](Saves-and-Accounts.md) before switching cores.

[Controls](Controls.md) · [Player menu](Player-Menu.md) · [Help with files](Library-and-Media.md)
