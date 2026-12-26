# Saves and accounts

Want family members to choose their own profile on a native client? [Pair that device on your LAN](Pair-a-Device.md). The administrator selects which profiles appear. Pairing is play-only; Management and browser sign-in still require the account password.

**In-game saves**, **emulator save states**, and **cloud sync** are different features. A core can support one without the others.

Cloud saves belong to the signed-in account. Supported browser targets restore before play and upload through their runtime bridge. A server target alone does not prove that a client can produce or restore the right format.

| Client lane | Current evidence |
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

The store retains conflicting stale uploads rather than silently replacing the current revision. Stop when a restore or upload fails and keep the local save. Do not copy a whole emulator installation, firmware folder or virtual hard disk into a cloud-save upload.
