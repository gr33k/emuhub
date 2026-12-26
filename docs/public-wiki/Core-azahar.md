# `azahar`

[All cores](Cores.md) · [Feature meanings](Feature-Support.md)

This core is **beta**. Its role and features depend on the system and client. A native provider with a similar name is a separate runtime.

| System | Role | RetroAchievements | Cloud-save mapping |
| --- | --- | --- | --- |
| [Nintendo 3DS](System-3ds.md) | Registry default | No earning lane listed in the reviewed EmuHub matrix | Server mapping: `native-bundle` / `.3dssave`; client round trip not established by this mapping |

| Other capability | Status |
| --- | --- |
| Preferred use | Start with a system's registry default; use this core only in its supported lane |
| Cheats | Not freshly qualified; requires a matching title/code and actual visible effect |
| Maximum players | Not qualified; no maximum inferred from upstream or original hardware |
| Gameplay tests | Limited runtime evidence recorded below; open gates remain |

## Recorded runtime checks

| System | Status | Evidence and limits |
| --- | --- | --- |
| [Nintendo 3DS](System-3ds.md) | BETA / PARTIAL | Azahar browser; public Chrome plus isolated CIA check; The format overlay is live; Harvest Moon status/content and its Mac Chrome title passed after restart. Earlier New Game/character-selection evidence remains limited. Sega 3D Classics .3ds (256 MiB) returned ready/CCI and public Mac Chrome showed Sega/M2 startup, save-data initialization, Professor Asobin and animated Power Drift PRESS BUTTON. This is a second cartridge/title-frame pass only: X/Enter/Z and a lower-screen click did not prove selection; gameplay, touch, audio, save restore and sustained play remain pending. Larger ROMs are not qualified. Brunswick single-content CIA reached title/touch only; The inspected Mario & Luigi - Superstar Saga (U).cia is GBA Virtual Console content rejected by Azahar, explaining the prior conversion black frame; it is not an unresolved ordinary 3DS game. A bounded detector/admin-message/UI candidate detected the real sample and passed 10/10 3DS tests but is not deployed; live status still offers Prepare. No automatic embedded GBA-ROM extraction is provided. CXI/APP/3DSX handling is deployed with 9/9 targeted tests, Vite build and container syntax checks passed, but no CXI/APP/3DSX game-owned browser frames are qualified; DspDump.3dsx is structurally ready only. A separate ELF/AXF source candidate validates 32-bit little-endian ARM headers, serves read-only and preserves extensions; 11/11 focused tests passed locally and on NAS, but it is not deployed and no real sample or Chrome gameplay has been tested. Compressed/archive qualification is unchanged (2026-10-07) |

[Web qualification details](Web-Qualification.md)

Read the linked system page for formats and system files. Verify input, audio, saves, performance and clean exit on your exact client/build before relying on it. [Controls](Controls.md) · [Saves](Saves-and-Accounts.md)
