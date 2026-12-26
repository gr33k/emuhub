# Where can I play?

**Start in the [Web Player](Frontend.md).** It comes with the server. Open the player address in a desktop browser, sign in and pick a game. You don't need an app to play a Web title.

**Native** means a compatible app runs the game on the device. It doesn't mean an app is available for every device, or that your browser is missing a plug-in.

## Upcoming native clients

The [PS5 client](PS5-Client.md) is coming soon for jailbroken consoles. We’re testing on firmware 4.03. There’s no public download yet.

Windows desktop and iOS are the next planned ports of the PS5 experience. They're separate from the upcoming Windows Server edition, which hosts the library.

In **Admin → Clients**, choose **Check releases** to check all seven platforms. Clicks within a minute reuse the same results. If GitHub limits requests, allow time for its limit to reset before trying again. The newest public build can be Development, Alpha, Beta, Release candidate, Preview or Release. A newer preview doesn't replace a stable installer. Use **Releases** to open a project's GitHub page. Private projects may show a 404 unless your GitHub account has access. The server checks public releases without your GitHub credentials.

| Device | Where things stand |
| --- | --- |
| Windows PC | [Windows desktop](Windows-Desktop.md) describes how the app hands games to local emulators. The built-in Web Player works independently. |
| Android, Android TV and Fire TV | Android is planned. Fire TV will be tested as a native app, not through the browser. |
| iPhone and iPad | The iOS port will evaluate TrollStore and StikDebug on compatible devices. No installation method or iOS version is confirmed yet. |
| LG webOS | Native TV app testing is planned separately from the Web Player. |
| macOS | Under consideration after Windows and iOS. No native installer yet. |
| PlayStation 5 | [PS5 client notes](PS5-Client.md) cover what has run on hardware and which features are still being tested. |
| Nintendo Switch 2 | [Switch 2 client notes](Switch-2-Client.md) explain the difference between a Switch 2 library and a client that runs on the console. |

## For developers

The client repositories are private. The following **public PS5 projects** cover individual emulators, not the EmuHub app. See each project for build instructions and technical details.

- [RetroArch for PS5](https://github.com/gr33k/EmuHub-PS5-RetroArch)
- [PS5SX2](https://github.com/gr33k/EmuHub-PS5SX2)
- [Vita3K for PS5](https://github.com/gr33k/EmuHub-Vita3K-PS5)

## Already testing a native build?

Use the instructions for your specific build. For [another browser](Pair-a-Device.md), you only need the player URL and an account. Check the [client matrix](Client-Core-Matrix.md) and [test a save](Saves-and-Accounts.md) before moving between clients.

[Back to the guide](Home.md) · [Web Player controls](Controls.md) · [Release notes](Release-Status.md)
