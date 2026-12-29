# Saves and accounts

Use **Settings → Accounts** to manage player accounts and **Settings → Frontend → Cloud Saves → Allow Cloud Saves** to enable sync. Sign into the same player profile in both browsers. A guest session is not an account backup. [Using another device](Pair-a-Device.md)

On nightly, in **Profile → Saves**, search by game, system or core. Open **History** to download a backup or restore it as your current save. Close the game on all devices before restoring. Expand the date and size line for the filename, revision and checksum.

New nightly installations keep the current save and two backups per game and core. In **Admin → Settings → Frontend → Cloud Saves → Save History**, choose the current save only or up to ten backups. Existing settings are preserved on upgrade. Reducing the limit removes older copies when you save settings, so download any you want to keep first.

**In-game saves**, **emulator save states**, and **cloud sync** are different features. A core can support one without the others.

Cloud saves belong to the signed-in account. Supported browser targets restore before play and upload through their runtime bridge. A server target alone does not prove that a client can produce or restore the right format.

The public release includes the browser. The native rows below describe separate development builds, not apps included with Docker.

| Client | Evidence |
| --- | --- |
| Browser | Save-target mappings exist for selected systems/cores; consult the system page. |
| iOS native | Compatible save-RAM mappings are integrated; test the exact native core. |
| webOS native | Qualified native sessions use their own restore/upload path. |
| Windows PCSX2 | Per-game memory-card integration and focused tests exist; a physical two-client round trip remains pending. |
| Other Windows providers | Do not assume browser save support applies to their native save folders. Provider-specific integration and qualification remain required. |

## Verify a save you care about

1. Sign in and make a recognizable in-game save.
2. Exit cleanly and confirm the cloud revision appears.
3. Start the same title on the intended second client and load that save in the game.
4. Advance it, exit, and confirm the newer save returns to the first client.

Close the game on one device before starting it on another. If an older session uploads late, the newest confirmed save stays active. Nightly puts the late copy in **Profile > Saves > History** under the usual backup limit. The Web Player pauses sync for that session. Reopen the game to load the current save, or close it everywhere and restore the copy you want from History. A higher revision number can mean a later upload, not more progress.

## When two saves differ

On builds with save comparison, EmuHub asks which copy to use if two sessions changed the same loaded save or it can’t confirm the starting revision. Identical copies don’t need a decision. A known older upload normally goes to History.

1. Open **Profile → Saves → Review saves → Compare saves**, or start the affected game on a client that supports the prompt.
2. Compare the device, game, system, save type, size and time. Times show when the server received the file, not how far you got. Older saves may say **Unknown device**.
3. Choose **Keep current** or **Use this copy**. **Cancel** leaves both saves alone. If another device saves while you decide, reopen the comparison.

Download the other copy from **History** before it ages out. With **current save only**, download it before saving again. Until you decide, normal backup cleanup skips unresolved copies. If a device has unsynced progress, keep its local copy and let it finish syncing before you switch devices.
