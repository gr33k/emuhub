# Choose a player

[Game compatibility](Client-Core-Matrix.md) · [Pair a browser](Pair-a-Device.md)

The Web Player comes with your server. Native apps connect to the same library but run games on the device you’re holding or sitting in front of. You don’t need a second server.

The [Web Player](Frontend.md) is available now. **PS5 Beta** and **Windows Pre-alpha** are in private testing. The remaining clients are planned. GitHub may show a 404 while a project is private.

| Client | Device | GitHub |
| --- | --- | --- |
| [PlayStation 5](PS5-Client.md) | Jailbroken PS5, tested on 4.03 | [emuhub-ps5](https://github.com/gr33k/emuhub-ps5) |
| [Windows](Windows-Desktop.md) | Windows 10 and 11 PCs | [emuhub-windows](https://github.com/gr33k/emuhub-windows) |
| iOS | iPhone and iPad | [emuhub-ios](https://github.com/gr33k/emuhub-ios) |
| Android | Phones and tablets | [emuhub-android](https://github.com/gr33k/emuhub-android) |
| Fire TV | Fire TV devices and streaming sticks | [emuhub-firetv](https://github.com/gr33k/emuhub-firetv) |
| LG webOS | LG smart TVs | [emuhub-webos](https://github.com/gr33k/emuhub-webos) |
| macOS | Macs and MacBooks | [emuhub-macos](https://github.com/gr33k/emuhub-macos) |

## Which clients support Netplay?

[Netplay](Frontend.md#netplay) is in experimental beta for two signed-in Web Player users. Native EmuHub lobbies are planned. Some PS5 cores have separate [RetroArch Netplay options](PS5-Client.md#netplay).

## Find an installer

Open the repository for your device and choose **Releases**. If there’s no installer for your device, use the Web Player for supported games. Apps ship separately, so a Windows release won’t include an Android package.

Already running EmuHub? Go to **Admin → Clients → Check releases**. Select a version to open that release on GitHub, or **Releases** for all versions. Previews stay separate from the stable download. Checking never installs anything.

For bugs and feature requests, open **Issues** in the app’s own repository. Include the app and server versions, your device and what happened. Leave out account details and private files.

Updating Docker updates the Web Player and Admin, not the apps installed on your devices. See [Back up or update EmuHub](Backup-and-Upgrades.md).

## Can I play every system on every device?

No. The wheel can show games that the current player can’t launch. Check [where each system plays](Client-Core-Matrix.md) before choosing a device. For example, [Switch 2 games](System-switch2.md) in your library are different from [running EmuHub on a Switch 2](Switch-2-Client.md).
