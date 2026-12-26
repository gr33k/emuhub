# `scummvm`

[All cores](Cores.md) · [Feature meanings](Feature-Support.md)

This core is listed in the source registry or achievement matrix. Its role and features depend on the system and client. A native provider with a similar name is a separate runtime.

| System | Role | RetroAchievements | Cloud-save mapping |
| --- | --- | --- | --- |
| [ScummVM](System-scummvm.md) | Registry default | No earning lane listed in the reviewed EmuHub matrix | Server mapping: `native-bundle` / `.scummvmsaves`; client round trip not established by this mapping |

| Other capability | Status |
| --- | --- |
| Preferred use | Start with a system's registry default; use this core only in its supported lane |
| Cheats | Not freshly qualified; requires a matching title/code and actual visible effect |
| Maximum players | Not qualified; no maximum inferred from upstream or original hardware |
| Gameplay tests | Limited runtime evidence recorded below; open gates remain |

## Recorded runtime checks

| System | Status | Evidence and limits |
| --- | --- | --- |
| [ScummVM](System-scummvm.md) | GAMEPLAY FRAME / POINTER FAILURE | Live Mac Chrome on the public frontend; Beavis and Butt-head Do U (Windows) reached cafeteria gameplay after the built-in warning; 4,598-entry staging took 8m54s. A game-area click displaced the cursor to the top instead of selecting the location. Bounded staging is live but is not a proven speed improvement. The archive-stream candidate passed 2/2 isolated tests on both Mac and NAS, preserving DOS header behavior; it and the mouse-capture UI fix remain undeployed. Sustained play, correct pointer controls and gamepad remain unqualified; the earlier variant mismatch remains open (2026-10-07) |

[Web qualification details](Web-Qualification.md)

Read the linked system page for formats and system files. Verify input, audio, saves, performance and clean exit on your exact client/build before relying on it. [Controls](Controls.md) · [Saves](Saves-and-Accounts.md)
