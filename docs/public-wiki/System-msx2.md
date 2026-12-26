# MSX2

[Systems](Systems.md) · [Cores](Cores.md) · [Client matrix](Client-Core-Matrix.md) · [Troubleshooting](Troubleshooting.md)

| Beta 1 | Web |
| --- | --- |
| System ID | `msx2` |
| Default core | [`bluemsx`](Core-bluemsx.md) |
| Playback | Not in the four-game public installation check. |
| RetroAchievements | [`bluemsx-ra-casual`](Core-bluemsx-ra-casual.md) · [Web support](Web-Achievements.md) |
| Cloud saves | Server mapping: `state` / `.state` |
| Cheats | Check the [game version and mode](Achievements-and-Cheats.md). No title-specific result claimed. |
| Maximum players | Not verified for this build. |

Earlier result: raw start / game frame observed. [Historical tests](Web-Qualification.md) are separate from the public Beta 1 install.

## Files and setup

Default container path: `/roms/msx2`. Registered scan extensions: `.rom`, `.mx1`, `.mx2`, `.dsk`, `.fdi`, `.cas`, `.m3u`, `.zip`, `.7z`. These extensions are scanner metadata, not a promise that every archive or disc layout boots.

| System file | Requirement | Purpose |
| --- | --- | --- |
| `MSX2.ROM` | Required | MSX2 BIOS |
| `MSX2EXT.ROM` | Required | MSX2 Extended BIOS |

Supply your own authorized files through [BIOS and firmware](BIOS-and-Firmware.md). Check [library formats](Library-and-Media.md) before scanning a disc or multi-file game.

## Core choices

| Core | Role | RetroAchievements | Cloud-save mapping |
| --- | --- | --- | --- |
| [`bluemsx`](Core-bluemsx.md) | Default | No achievement mapping for this core | Server mapping: `state` / `.state` |
| [`fmsx`](Core-fmsx.md) | Alternative | No achievement mapping for this core | Server mapping: `state` / `.state` |
| [`bluemsx-ra-casual`](Core-bluemsx-ra-casual.md) | Achievement variant | Qualified Web core | Server mapping: `state` / `.state` |

These are server mappings, not a guarantee that two clients can exchange a save. [Test a restore](Saves-and-Accounts.md) before switching cores.

[Controls](Controls.md) · [Player menu](Player-Menu.md) · [Help with files](Library-and-Media.md)
