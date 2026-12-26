# Maintain the system and core catalog

Every system gets a stable `System-<id>` page; every core gets `Core-<id>`. Shared cores link to all relevant systems. New candidates use the same IDs and fields, so promotion never requires rearranging the Wiki.

## Required record

| Field | What to record |
| --- | --- |
| System and core IDs | Exact source identifiers; do not derive them from display names |
| Availability | Planned, registered, beta, native only, or verified on a named lane |
| Default / preferred core | Source default, saved override if relevant, and reason for any recommendation |
| Formats and BIOS | Exact supported files and user-supplied requirements |
| RetroAchievements | Core/companion, mode, qualification date and evidence |
| Cloud saves | Actual save format, client integration, restore/upload and round-trip evidence |
| Cheats | Code format, title/version, visible effect and policy limits |
| Maximum players | Tested count, title, controllers and local/netplay distinction |
| Test status | Client/build/device, date, game-owned picture, input, audio, sustained play, exit and cleanup |

Keep candidates in [Planned candidates](Planned-Candidates.md) until implementation exists. Unknown means unknown; do not turn an upstream feature list into an EmuHub support claim.

The generator is `scripts/docs/build-public-catalog.mjs`. It reads the source registry and capability maps, generates the two indexes and their detail pages, and fails if IDs would collide. Page-level runtime evidence should be added through the reviewed evidence JSON, not typed into generated pages that will be overwritten. Keep private host paths, raw logs and credentials outside that JSON.

Before publication, run the docs validator, check the changes, verify links and inspect screenshots for private data. The release audit remains separate from documentation validation.

Repository pages use `.md` links so navigation works before the Wiki is available. To prepare the separate Wiki payload, run `node scripts/docs/export-public-wiki.mjs <empty-output-directory>`. It converts page links to Wiki form and copies only the reviewed screenshot. It never changes visibility or pushes.
