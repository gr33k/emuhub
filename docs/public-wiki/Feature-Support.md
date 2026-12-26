# Reading feature support

The catalog separates **configuration** from **tested behavior**. The system and core pages were checked against [the first public build](Web-Qualification.md). Only the named games in that report were part of the public clean-install test.

| Label | Meaning |
| --- | --- |
| Web | A browser route exists. Availability still depends on installed files, settings and the selected title. |
| Registered | The source knows this system/core. Availability still depends on client, artifacts and settings. |
| Beta | The source marks the system/core as under qualification. |
| Native only | The Web Player can show the library but does not launch it. A core can still be listed for another client. |
| Recorded RA qualification | The project's achievement matrix records a qualified lane. See the [44 Web systems](Web-Achievements.md) for the scope. |
| Save target mapped | The server accepts the named save format/core. A working client restore/upload bridge still needs evidence. |
| Not qualified | No reviewed test result is supplied for this capability and lane. This does not mean the hardware or upstream emulator cannot do it. |

**Preferred core:** start with the registry default unless your installed configuration or a title-specific guide says otherwise. An achievement companion is preferred only for its documented earning lane; it is not a blanket replacement.

**Maximum players:** not inferred from the original console, an upstream emulator, detected controllers or a netplay player limit. Record a maximum only after a named multiplayer title works with that many players on the stated client/core. Current generated pages explicitly retain this open gate.

**Cheats:** a catalog entry or a cheat API is not proof of a title's cheat effect. **Cloud saves:** a mapped target is not a cross-client round-trip pass. **RetroAchievements:** official provider support is separate from EmuHub's implemented earning lane.
