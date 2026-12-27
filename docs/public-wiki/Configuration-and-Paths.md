# Configuration and paths

EmuHub uses **container paths** when scanning and launching games. The left side of a Docker mount is a folder on your host; the right side is what EmuHub sees.

| Container path | Contents | Persistence |
| --- | --- | --- |
| `/config` | Settings, accounts, library configuration and save-sync records | Back up; writable by both services |
| `/data` | Media, runtime downloads, generated launch assets and BIOS bundles | Back up; writable by both services |
| `/roms/<systemId>` | User-supplied games | Prefer read-only; same mount in both services |

Use both persistent folders in backup/restore procedures. Do not guess a save's location from its file extension or copy only the visible artwork folder.

For example, `/mnt/games/nes:/roms/nes:ro` maps a host folder to `/roms/nes`. Enter `/roms/nes` in the scanner. System IDs are case-sensitive: `segaCD`, `segaMD`, and `segaSaturn` must keep their capitalization.

## Where to change things

- **ROM Scanner:** library folders, extensions and subfolder scanning.
- **Configs:** per-system core selection and supported emulator settings.
- **Settings:** server, network and application preferences.
- **Themes:** presentation and media selection.
- **BIOS:** required system files and validation.

Use the UI for normal changes. Before manual config edits, stop writers and back up the original file. Keep private credentials, account stores, TLS keys and local deployment addresses outside the public repository.

The [system pages](Systems.md) list registry defaults. Saved administrator settings and client routing can override those defaults. A default does not mean every alternate is available or tested.
