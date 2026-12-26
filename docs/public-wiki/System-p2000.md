# Philips P2000T

[All systems](Systems.md) · [Core catalog](Cores.md) · [Feature meanings](Feature-Support.md)

| Item | Current record |
| --- | --- |
| System ID | `p2000` |
| Availability | Registered; check client routing |
| Default / preferred starting core | [`m2000`](Core-m2000.md); saved settings and native clients can override it |
| RetroAchievements | No earning lane listed in the reviewed EmuHub matrix |
| Cloud saves | Server mapping: `state` / `.state`; client round trip not established by this mapping |
| Cheats | Title/core-specific; no fresh execution test in this documentation pass |
| Maximum players | Not qualified for this client/core; no supported maximum is asserted |
| Tested status | CURRENT PROMPT / INPUT PENDING — Public Mac Chrome; M2000; Doolhof.zip at /play/p2000/doolhof; exact build not recorded; Current Doolhof reached its original maze/title and Toelichting J/N prompt. Short focused-canvas N/Shift+N did not establish continuation; animated maze redraw is not control evidence. Historical /play/p2000/3d-doolhof-2-19xx-nl now reports Game not found because that ROM is absent from the current mount. Keep the older 3D Doolhof 2 test separate from this different ROM; input/gameplay and sustained play remain pending (2026-10-07). |

[Detailed result and limits](Web-Qualification.md)

## Files and setup

Default container path: `/roms/p2000`. Registered scan extensions: `.cas`, `.zip`. These extensions are scanner metadata, not a promise that every archive or disc layout boots.

| System file | Requirement | Purpose |
| --- | --- | --- |
| None in the registry | — | Native providers may have additional requirements. |

Supply your own authorized files through [BIOS and firmware](BIOS-and-Firmware.md). Check [library formats](Library-and-Media.md) before scanning a disc or multi-file game.

## Core choices

| Core | Role | RetroAchievements | Cloud-save mapping |
| --- | --- | --- | --- |
| [`m2000`](Core-m2000.md) | Registry default | No earning lane listed in the reviewed EmuHub matrix | Server mapping: `state` / `.state`; client round trip not established by this mapping |

Achievement qualification refers to the named earning lane and its recorded date; it does not qualify all alternate cores or native clients. Cloud mappings do not prove cross-client compatibility.

## Before a long session

Select this system and core in the live Help page for controls. Confirm game-owned picture, audio, input, sustained play, save/restore and clean Exit on the client you intend to use. Test every intended player in a multiplayer title. Keep untested features marked open.
