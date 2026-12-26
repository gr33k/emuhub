# `vice_xvic`

[All cores](Cores.md) · [Feature meanings](Feature-Support.md)

This core is listed in the source registry or achievement matrix. Its role and features depend on the system and client. A native provider with a similar name is a separate runtime.

| System | Role | RetroAchievements | Cloud-save mapping |
| --- | --- | --- | --- |
| [VIC-20](System-vic20.md) | Registry default | No earning lane listed in the reviewed EmuHub matrix | Server mapping: `state` / `.state`; client round trip not established by this mapping |

| Other capability | Status |
| --- | --- |
| Preferred use | Start with a system's registry default; use this core only in its supported lane |
| Cheats | Not freshly qualified; requires a matching title/code and actual visible effect |
| Maximum players | Not qualified; no maximum inferred from upstream or original hardware |
| Gameplay tests | Limited runtime evidence recorded below; open gates remain |

## Recorded runtime checks

| System | Status | Evidence and limits |
| --- | --- | --- |
| [VIC-20](System-vic20.md) | HISTORICAL START PASS / REPLAY INCONCLUSIVE | Public Mac Chrome; VICE xVIC, exact build not recorded; The September 8/9 live checkpoint records held X/Z fire starting Attack of the Mutant Camels and reaching game content in Gamepad mode. Earlier start-level response is also retained. October 7 short raw/retropad taps at the press-fire screen did not establish a new start, but this is inconclusive and does not override the held-input pass or prove a regression. Right Control then Z/B had no confirmed port switch; live xVIC Backend Core Options exposes no generic joyport selector. Full controls, physical gamepad and sustained play remain pending; no system-wide port override is justified (2026-10-07) |

[Web qualification details](Web-Qualification.md)

Read the linked system page for formats and system files. Verify input, audio, saves, performance and clean exit on your exact client/build before relying on it. [Controls](Controls.md) · [Saves](Saves-and-Accounts.md)
