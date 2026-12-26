# DOS and ScummVM libraries

These systems launch collections of game data, often with more than one file. Keep each game's files together and test a small library before a bulk scan.

## DOS

The registry defaults to `dosbox_pure`, with `dosbox_core` as an alternate. Scan formats include ZIP, DOSZ, EXE, COM and BAT; a detected executable still needs its supporting files and a suitable startup command.

Keep a game's directory layout intact. For disc games, retain the disc descriptor and referenced tracks. EmuHub has title-specific launch adapters and may prepare a runtime archive; avoid flattening directories or replacing the shared DOS profile to fix one game. Protected, installer-style and unusual multi-disc titles need separate checks.

MT-32 control/PCM ROMs and a Gravis Ultrasound support pack are optional registry entries. Supply your own authorized files if your selected sound configuration needs them. Their presence alone does not verify sound or game speed.

Use the player's keyboard/gamepad input choice for the task at hand. Test typing, pointer capture if needed, audio, saving, and a clean return to the wheel. See the [DOS system page](System-dos.md).

## ScummVM

The registry scans `.svm` and `.zip`. A launch entry or archive needs the actual game data required by the supported engine. Keep files together and use the existing adapter instead of renaming an unrelated executable to `.svm`.

Open **Player tools** for the native Save / Load menu, virtual keyboard, game menu and mouse capture. ScummVM's native game saves are different from emulator save states; do not promise rewind or state serialization for this core.

Verify that a save loads inside the game. For cloud sync, verify the supported native-save bundle path and both ends of a round trip. Use EmuHub's Exit control if a game's own Quit command lands in an emulator menu, and report the exact title/client. See the [ScummVM system page](System-scummvm.md).

## If the wrong edition opens or clicks miss their target

Check the exact game and platform shown in the running game. A DOS and an Amiga version can share a title. Check the original folder or archive before changing a system-wide setting.

Earlier [browser tests](Web-Qualification.md) found pointer alignment and capture issues in ScummVM. Before a long session, try selecting an object and dragging it. If the cursor lands elsewhere, note the browser, zoom, game edition and whether you used mouse capture. Save before changing modes.
