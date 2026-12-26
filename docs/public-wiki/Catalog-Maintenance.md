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

## Update and check the guides

Edit `docs/public-wiki/` in a clean checkout. Compare system IDs, extensions, mount paths and BIOS entries with `src/config/systems.ts`. Apply `src/lib/webNativeOnly.ts` **as well as** registry flags. Check `server/retroachievements-support-matrix.js` and `server/save-sync.js` for achievement and save mappings. Update both sides of each system/core link and the indexes.

Use the public documentation tools from the project root:

```sh
node scripts/docs/validate-public-docs.mjs
node scripts/docs/export-public-wiki.mjs ../emuhub-wiki-export
```

Choose an empty output directory outside the source. The exporter copies the guide, two screenshots and six example files. It does not publish. Check the links, screenshots and version against the release before updating the separate Wiki repository.
