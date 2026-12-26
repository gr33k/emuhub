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

**October 7 check:** a requested Monkey Island floppy-DOS route displayed an Amiga variant instead. The scene is not proof of correct routing or working pointer controls. Mouse movement, click/drag, gamepad and save/exit remain unqualified. Verify the displayed game and variant before reusing a test URL. [Current browser results](Web-Qualification.md)

## Current launch and pointer limits

The live Windows-version check of **Beavis and Butt-head Do U** reached an actual cafeteria gameplay frame after ScummVM's built-in unsupported-game warning. This qualifies only the observed game-owned frame, not sustained play or working controls. A click in the game area displaced the in-game cursor to the top instead of selecting the intended location.

The frontend staging overlay is live: it handles at most four archive files concurrently and shows completed-file progress from 82% to 94%. The observed 4,598-entry staging interval was 8m54s—about nine minutes. The live overlay must not be described as a speed improvement. A separate backend performance candidate passed 2/2 isolated archive-stream tests on both Mac and NAS, preserving DOS header behavior and byte-identical ZIP output in the tested modes. It still awaits approval and deployment; its benefit is not established live.

Changing **Mouse capture On → Off** restarted the player in the live check. The source fix passed the NAS build but awaits a coordinated UI release. Avoid switching capture mid-session until the no-restart behavior is verified. Pointer movement, click/drag and physical gamepad controls remain unqualified. [Browser evidence](Web-Qualification.md)
