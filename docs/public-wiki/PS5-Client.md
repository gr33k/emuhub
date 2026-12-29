# EmuHub on PlayStation 5

[PS5 on GitHub](https://github.com/gr33k/emuhub-ps5) · [Other clients](Clients.md)

**Private beta.** No public package is available yet. GitHub may show a 404 until the repository opens.

The PS5 client requires a jailbroken console. We’ve tested firmware **4.03** with a DualSense controller. Other firmware versions may work, but we haven’t confirmed them.

Browse the same wheel you use in your browser, pick a game with your DualSense and play it on the console. Your server hosts the library. The PS5 runs the game.

## Playing on PS5

- Browse the wheel, launch a game and return to the same selection with your controller.
- Manage local games on internal storage, M.2 or USB. [See the full system list](Client-Core-Matrix.md#native-clients).
- Launch compatible PS4 and PS5 games already installed on the console. The PS5 runs them directly. EmuHub adds them to the wheel and can [fill in missing artwork](PS5-Installed-Artwork.md).
- Use shaders, bezels and RetroAchievements on supported games and cores.

### Moving between PS5 and a browser

Use the same player, game and compatible core on both devices. Save **in the game**, exit normally and let the upload finish before opening it elsewhere. A save state is not a substitute for an in-game save.

If another device has an older local copy, check the current save and its [history](Saves-and-Accounts.md) before continuing. If your slots look empty, exit without saving.

## Netplay

Some RetroArch cores offer **Host** and **Join** in the Quick Menu. These preliminary options are separate from the [Web Player lobby](Frontend.md#netplay). The Native clients switch in Admin does not control them.

## Before installing

- **Server:** The current private build was tested with EmuHub nightly .29. Check the package notes for the server version needed for storage and cloud saves.
- **Console:** The 4.03 setup used kstuff and ShadowMountPlus beta4. The kstuff version wasn't recorded. If you're on another firmware, check that your kstuff version supports it. We haven't verified other firmware versions.
- **File transfers:** The test setup used ftpsrv-drakmor 1.16-ng-stable. You don't need FTP for normal play. The app starts its own Helper.
- **PS5Upload is optional.** If you use it with ShadowMountPlus, leave **automatic folder remount** disabled. This is the setting used during restart checks, not a guarantee against crashes.

## First setup

1. Enable LAN HTTPS on your EmuHub server. Connect the PS5 to the same network.
2. Choose your server, pair the console and sign in with an authorized player.
3. Launch a game from the wheel and return to your library using the in-game menu.
4. For systems that need extra files, check [BIOS and firmware](BIOS-and-Firmware.md). [Switch firmware on PS5](PS5-Switch-Firmware.md) requires separate approval. Personal Switch keys still need manual setup on the PS5 and aren't included in the app.

Seeing games on the wheel confirms that the client can read your library. It does not mean the console has the files its emulator needs. The nightly server can report BIOS availability to compatible clients, but the console still checks its own setup.

## Games we’ve launched on PS5

We’ve used the same console for *1941: Counter Attack* on SuperGrafx and the games below. These are examples of games that have started on hardware. Some reached the title screen or menu; performance and controls vary by game.

| System | Game |
| --- | --- |
| [Nintendo 3DS](System-3ds.md) | *Harvest Moon: The Lost Valley* |
| [Nintendo GameCube](System-gamecube.md) | *The Legend of Zelda: Collector’s Edition* |
| [Nintendo Switch](System-switch.md) | *Arcade Archives Donkey Kong* |
| [Nintendo Switch 2](System-switch2.md) | *Splatoon Raiders* |
| [Nintendo Wii](System-wii.md) | *The Legend of Zelda: Skyward Sword* |
| [Nintendo Wii U](System-wiiu.md) | *007 Legends* |
| [PlayStation 2](System-ps2.md) | *Avatar: The Last Airbender – Into the Inferno* |
| [PlayStation 3](System-ps3.md) | *Borderlands 2* |
| [PlayStation Vita](System-vita.md) | *Gravity Rush* |
| [Xbox](System-xbox.md) | *007: NightFire* |
| [Xbox 360](System-xbox360.md) | *The Amazing Spider-Man 2* |

For *Skyward Sword* on Wii, the right stick moves the pointer. For Switch 2, see [how to organize NUP packages](System-switch2.md).

## Do I need another server?

No. The PS5 app connects to your EmuHub server over your home network. Keep Admin and console access on your LAN. You don't need to forward any ports to connect on your home network.

## Where do I get the app?

When the beta opens, look for the installer and setup instructions in [PS5 Releases](https://github.com/gr33k/emuhub-ps5/releases). The [server](Release-Status.md) updates separately.

[See all bundled PS5 emulators and cores](PS5-Emulators-and-Cores.md). You don’t need to install them separately.

[Other clients](Clients.md) · [System and core matrix](Client-Core-Matrix.md) · [Back to the guide](Home.md)
