# Games and media

Supply your own authorized game files. EmuHub indexes your folders; it does not supply a commercial game library.

1. Add a read-only mount for each system to both services.
2. In **ROM Scanner**, choose the matching container path and extensions.
3. Enable subfolder scanning only when your layout needs it.
4. Scan, review the results in **Library Manager**, and try one title.
5. Use **Media Scraper** to add metadata and artwork, or provide your own media.

Select **Game A-Z** in Library Manager to reverse the order. Sorting applies to the whole filtered list, not just the current page. It does not reorder a player's wheel.

For PlayStation 3, put single-file disc images directly in `PS3ISO` under the mounted PS3 folder. Search for the filename without the extension. **PS3 ISO** marks a disc found outside the folder-game catalog. You can check its artwork here, but the label does not mean it can launch in a browser. Favorites and visibility controls are available for catalog entries.

## A game is listed but won’t start

Open **ROM Scanner → Game readiness** for systems that require extra file checks. Check [Web versus native support](Systems.md) before preparing a large library. A successful scan doesn’t mean the browser has an emulator for that system.

## In-game bezels

In Admin, use **Player bezels** for system frames. These are separate from wheel artwork. EmuHub looks for a flat frame by default, using [Duimon](https://github.com/Duimon/Retroarch-Overlays) first and [Batocera](https://github.com/batocera-linux/batocera-bezel) when available as a fallback. Enable **Show in players** to use installed frames in compatible players. Curved artwork requires a compatible geometry mode. Not every system has a dedicated frame.

Choose **Compare designs** where available. Select a preview to use that design on the next launch. You can keep multiple downloads and switch between them. Game Boy has a large-screen Batocera option (85% of frame height) and a full-device Duimon option (57%). For DOS, compare the two PC frames. **Revert bezel** removes the fitted selection and restores the previous custom image if present. Pick NES or Famicom, SNES or Super Famicom, PC Engine or TurboGrafx-16, and PC Engine CD or TurboGrafx-CD. This changes only the frame, not your games, core or region.

Downloads use pinned copies from the [Duimon fork](https://github.com/gr33k/Retroarch-Overlays) and [Batocera fork](https://github.com/gr33k/batocera-bezel).

Back up the installed artwork with your data. If you configured a separate system frame directory, back that up too. Downloads use fixed revisions and file checksums, not the newest upstream version.

## Formats that need care

| Library | Practical rule |
| --- | --- |
| Cartridge games | Use the extensions listed on the system page. A listed ZIP extension does not make every archive layout compatible. |
| Arcade | Match the exact core's ROM-set version and required parent/device files. Keep set filenames intact. FBNeo and MAME sets are not interchangeable. |
| Multi-track discs | Keep the descriptor and all referenced tracks together. Do not rename tracks independently. |
| Sega CD | The current curated library workflow uses CHD; do not switch it to extracted CUE/BIN as a generic troubleshooting step. |
| DOS / ScummVM | Keep each game's required data together. Launch adapters may create a runtime copy without changing originals. |
| Amiga | Start with a known-good ADF layout. Installer-style and WHDLoad archives need separate qualification. |
| Modern native systems | The native provider owns supported formats, firmware and installation requirements. A scanner entry is not proof of a working launch. |

## Scraping

Open **Settings → Credentials** in Admin. Save your ScreenScraper account there. IGDB has its own connection settings. Testing a connection does not save edits. In **Media Scraper**, select a system, the missing media you want and a small scan first. ScreenScraper end-user login and application developer credentials are separate. An empty result is different from an authentication, quota or service error; review the reported status before retrying a whole library.

Keep good artwork when retrying missing files. Do not publish downloaded game media as part of a source release without reviewing its redistribution rights. For a missing item, record its system, title, media type and provider response without including credentials.
