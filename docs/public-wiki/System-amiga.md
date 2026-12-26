# Amiga

[All systems](Systems.md) · [Core catalog](Cores.md) · [Feature meanings](Feature-Support.md)

| Item | Current record |
| --- | --- |
| System ID | `amiga` |
| Availability | Registered; check client routing |
| Default / preferred starting core | [`puae`](Core-puae.md); saved settings and native clients can override it |
| RetroAchievements | No earning lane listed in the reviewed EmuHub matrix |
| Cloud saves | No server target listed for this system/core |
| Cheats | Title/core-specific; no fresh execution test in this documentation pass |
| Maximum players | Not qualified for this client/core; no supported maximum is asserted |
| Tested status | MAIN MENU / INPUT PENDING — Public Mac Chrome; PUAE; A-10 Tank Killer Disc 1 of three selected; exact build not recorded; At /play/amiga/a-10-tank-killer, AmigaDOS/Dynamix and a lengthy but progressing aircraft intro/credits led to MAIN MENU with FLY ONE MISSION; the outer loader cleared. Browser-automated first-row click and focused Enter did not establish selection. One click appeared to place the cursor at the left edge, but a physical replay is needed before declaring a mouse-mapping bug. Mouse move/click/drag, keyboard selection, gamepad, flight gameplay, disk switching, saves and sustained play remain pending (2026-10-07). |

[Detailed result and limits](Web-Qualification.md)

## Files and setup

Default container path: `/roms/amiga`. Registered scan extensions: `.adf`, `.ipf`, `.hdf`, `.zip`. These extensions are scanner metadata, not a promise that every archive or disc layout boots.

| System file | Requirement | Purpose |
| --- | --- | --- |
| `kick34005.A500` | Required | Kickstart v1.3 rev 34.005 |
| `kick33180.A500` | Optional | Kickstart v1.2 rev 33.180 |
| `kick37175.A500` | Optional | Kickstart v2.04 rev 37.175 |
| `kick40063.A600` | Optional | Kickstart v3.1 rev 40.063 |
| `kick40068.A1200` | Optional | Kickstart v3.1 rev 40.068 |

Supply your own authorized files through [BIOS and firmware](BIOS-and-Firmware.md). Check [library formats](Library-and-Media.md) before scanning a disc or multi-file game.

## Core choices

| Core | Role | RetroAchievements | Cloud-save mapping |
| --- | --- | --- | --- |
| [`puae`](Core-puae.md) | Registry default | No earning lane listed in the reviewed EmuHub matrix | No server target listed for this system/core |

Achievement qualification refers to the named earning lane and its recorded date; it does not qualify all alternate cores or native clients. Cloud mappings do not prove cross-client compatibility.

## Before a long session

Select this system and core in the live Help page for controls. Confirm game-owned picture, audio, input, sustained play, save/restore and clean Exit on the client you intend to use. Test every intended player in a multiplayer title. Keep untested features marked open.
