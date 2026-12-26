# Nintendo 3DS: native only

**EmuHub v1 Beta can index Nintendo 3DS games, but it doesn’t launch them in the Web Player.** The [system profile](System-3ds.md) lists Azahar as the default. You need a separate compatible native client to play. There’s no public native installer in this release.

## Why does a title appear but not play?

1. Check your [mount](Configuration-and-Paths.md) and the extensions on the system page.
2. In Admin, open **ROM Scanner → Game readiness**. Check the result for the individual file. A scan counts entries; preparation checks whether the format can be used.
3. Keep each original file intact. A CIA package isn't a cartridge image. Changing its extension to `.3ds` or `.cci` does not convert it. Don’t assume every CIA, multi-content package or homebrew file is supported.
4. If a title needs review, include the file type and the exact message in a [report](Troubleshooting.md). Never attach a game, firmware, keys or account data.

The [October browser experiments](Web-Qualification.md) predate the public beta. They don’t override the current [Web routing rules](https://github.com/gr33k/emuhub/blob/v0.1.0-beta.1/src/lib/webNativeOnly.ts).
