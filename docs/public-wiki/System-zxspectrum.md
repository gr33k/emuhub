# ZX Spectrum

[Systems](Systems.md) · [Cores](Cores.md) · [Client matrix](Client-Core-Matrix.md) · [Troubleshooting](Troubleshooting.md)

| Beta 1 | Web |
| --- | --- |
| System ID | `zxspectrum` |
| Default core | [`fuse`](Core-fuse.md) |
| Playback | Launch failed in an earlier browser check. [See notes](Web-Qualification.md). |
| RetroAchievements | No Web achievement support listed |
| Cloud saves | Server mapping: `state` / `.state` |
| Cheats | Check the [game version and mode](Achievements-and-Cheats.md). No title-specific result claimed. |
| Maximum players | Not verified for this build. |

Earlier result: live launch failure. [Historical tests](Web-Qualification.md) are separate from the public Beta 1 install.

## Files and setup

Default container path: `/roms/zxspectrum`. Registered scan extensions: `.tzx`, `.tap`, `.z80`, `.rzx`, `.scl`, `.trd`. These extensions are scanner metadata, not a promise that every archive or disc layout boots.

| System file | Requirement | Purpose |
| --- | --- | --- |
| `fuse/128p-0.rom` | Optional | Pentagon 128K ROM 0 |
| `fuse/128p-1.rom` | Optional | Pentagon 128K ROM 1 |
| `fuse/trdos.rom` | Optional | Pentagon TR-DOS ROM |
| `fuse/gluck.rom` | Optional | Pentagon 512K Gluck ROM |
| `fuse/256s-0.rom` | Optional | Scorpion 256K ROM 0 |
| `fuse/256s-1.rom` | Optional | Scorpion 256K ROM 1 |
| `fuse/256s-2.rom` | Optional | Scorpion 256K ROM 2 |
| `fuse/256s-3.rom` | Optional | Scorpion 256K ROM 3 |

Supply your own authorized files through [BIOS and firmware](BIOS-and-Firmware.md). Check [library formats](Library-and-Media.md) before scanning a disc or multi-file game.

## Core choices

| Core | Role | RetroAchievements | Cloud-save mapping |
| --- | --- | --- | --- |
| [`fuse`](Core-fuse.md) | Default | No achievement mapping for this core | Server mapping: `state` / `.state` |

These are server mappings, not a guarantee that two clients can exchange a save. [Test a restore](Saves-and-Accounts.md) before switching cores.

[Controls](Controls.md) · [Player menu](Player-Menu.md) · [Help with files](Library-and-Media.md)
