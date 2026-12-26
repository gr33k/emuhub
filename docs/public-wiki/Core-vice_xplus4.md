# `vice_xplus4`

[All cores](Cores.md) · [Feature meanings](Feature-Support.md)

This core is listed in the source registry or achievement matrix. Its role and features depend on the system and client. A native provider with a similar name is a separate runtime.

| System | Role | RetroAchievements | Cloud-save mapping |
| --- | --- | --- | --- |
| [Commodore Plus/4](System-plus4.md) | Registry default | No earning lane listed in the reviewed EmuHub matrix | Server mapping: `state` / `.state`; client round trip not established by this mapping |

| Other capability | Status |
| --- | --- |
| Preferred use | Start with a system's registry default; use this core only in its supported lane |
| Cheats | Not freshly qualified; requires a matching title/code and actual visible effect |
| Maximum players | Not qualified; no maximum inferred from upstream or original hardware |
| Gameplay tests | Limited runtime evidence recorded below; open gates remain |

## Recorded runtime checks

| System | Status | Evidence and limits |
| --- | --- | --- |
| [Commodore Plus/4](System-plus4.md) | AUTO-BOOT / TITLE ONLY | Public Mac Chrome; VICE xPlus4; keyboardMode=retropad, joystick port 1, fast-load enabled; exact build not recorded; plus4/007 auto-booted from BASIC to the game-owned 007 title/splash. Short Z, X and Space presses on the canvas did not visibly advance. Only auto-boot and title are qualified; physical gamepad, movement, fire and sustained play remain pending. Historical route evidence does not close these input checks (2026-10-07) |

[Web qualification details](Web-Qualification.md)

Read the linked system page for formats and system files. Verify input, audio, saves, performance and clean exit on your exact client/build before relying on it. [Controls](Controls.md) · [Saves](Saves-and-Accounts.md)
