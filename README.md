<p align="center">
  <a href="https://emuhub.tv/"><img src="https://emuhub.tv/assets/retro-paradise-lockup.webp" width="640" alt="EmuHub Retro Paradise"></a>
</p>

<h1 align="center">EmuHub</h1>
<p align="center"><strong>Configure it once, play anywhere.</strong></p>
<p align="center">
  <a href="docs/public-wiki/Setup-Builder.md"><strong>Install with Docker</strong></a> &nbsp;·&nbsp;
  <a href="#native-clients"><strong>Native clients</strong></a> &nbsp;·&nbsp;
  <a href="https://emuhub.tv/">emuhub.tv</a> &nbsp;·&nbsp;
  <a href="docs/public-wiki/Systems.md">Systems</a> &nbsp;·&nbsp;
  <a href="docs/public-wiki/Controls.md">Controls</a><br>
  <a href="docs/public-wiki/Home.md">Player &amp; Admin guide</a> &nbsp;·&nbsp;
  <a href="docs/public-wiki/Backup-and-Upgrades.md">Back up &amp; update</a> &nbsp;·&nbsp;
  <a href="docs/public-wiki/Release-Status.md">Release notes</a> &nbsp;·&nbsp;
  <a href="CHANGELOG.md">Changelog</a><br>
  <a href="https://emuhub.tv/updates/">EmuHub News</a> &nbsp;·&nbsp;
  <a href="https://x.com/EmuHubTV">@EmuHubTV on X</a>
</p>

**[EmuHub v1 Beta](https://github.com/gr33k/emuhub/releases/tag/v0.1.0-beta.2)** · Linux AMD64 · `gr33k420/emuhub:beta` · [Wiki](https://github.com/gr33k/emuhub/wiki)

EmuHub puts your games on one wheel, from the Atari 2600 to Nintendo Switch 2. Host the library on your PC or NAS, add artwork and gameplay previews, then pick a game from your favorites. Sign in to sync saves and earn [RetroAchievements](docs/public-wiki/Achievements-and-Cheats.md) in supported games.

**[Netplay](docs/public-wiki/Frontend.md#netplay) (experimental beta)** lets two signed-in players play together in a browser. On a server with Netplay enabled, press **N** at the wheel to open the lobby. Native EmuHub lobbies are planned.

Use `gr33k420/emuhub:beta` in Compose. A plain `docker pull gr33k420/emuhub` gets the same image via `:latest`. Choose `:nightly` only if you want to test upcoming changes.

## Where can I play?

| Where to play | Systems | Availability |
| --- | --- | --- |
| **[Web Player](docs/public-wiki/Frontend.md)** | Arcade, NES, SNES, Genesis, DOS, PlayStation, Nintendo 64, Nintendo DS [and more](docs/public-wiki/Client-Core-Matrix.md#web-player) | 65 systems in your browser. No separate app needed. |
| **Web beta** | [Dreamcast](docs/public-wiki/System-dreamcast.md) and [PSP](docs/public-wiki/System-psp.md) | Performance varies by game and device. [GameCube](docs/public-wiki/System-gamecube.md) is experimental. |
| **[Native clients](docs/public-wiki/Clients.md)** | PS2, PS3, PS Vita, 3DS, GameCube, Wii, Wii U, Switch, Switch 2, Xbox, Xbox 360 and the classics. [Full system list](docs/public-wiki/Client-Core-Matrix.md#native-clients) | PS5 Beta and Windows Pre-alpha are private. Switch and Switch 2 aren't in the Windows installer. |
| **[PS4 and PS5 games](docs/public-wiki/Client-Core-Matrix.md#ps4-and-ps5-games)** | Compatible games installed on a PS5 run on the console itself. | Windows emulation is experimental and isn't included in the installer. |

[Explore all 78 systems](docs/public-wiki/Systems.md) · [Tour the Web Player](https://emuhub.tv/experience/) · [Compare players](docs/public-wiki/Clients.md)

## Native clients

The Web Player comes with Docker. Native apps use the same library but run games on your device. The **PS5 Beta** and **Windows Pre-alpha** are in private testing. [Compare clients and find releases](docs/public-wiki/Clients.md).

| Client | Device | GitHub |
| --- | --- | --- |
| [PlayStation 5](docs/public-wiki/PS5-Client.md) | Jailbroken PS5, tested on 4.03 | [emuhub-ps5](https://github.com/gr33k/emuhub-ps5) |
| [Windows](docs/public-wiki/Windows-Desktop.md) | Windows 10 and 11 PCs | [emuhub-windows](https://github.com/gr33k/emuhub-windows) |
| iOS | iPhone and iPad | [emuhub-ios](https://github.com/gr33k/emuhub-ios) |
| Android | Phones and tablets | [emuhub-android](https://github.com/gr33k/emuhub-android) |
| Fire TV | Fire TV devices and streaming sticks | [emuhub-firetv](https://github.com/gr33k/emuhub-firetv) |
| LG webOS | LG smart TVs | [emuhub-webos](https://github.com/gr33k/emuhub-webos) |
| macOS | Macs and MacBooks | [emuhub-macos](https://github.com/gr33k/emuhub-macos) |

These are project links, not installer downloads. GitHub shows a 404 for private projects until they open. Once a client ships, look under **Releases** in its repository or **Admin → Clients**.

## Running EmuHub

| Open | What you'll find |
| --- | --- |
| **[Web Player](docs/public-wiki/Frontend.md)** · port `8080` | Browse system and game wheels, watch previews, search your library and launch supported games. No separate player download. |
| **[Admin](docs/public-wiki/Administration.md)** · port `3000` | Scan your folders, fetch artwork, set up accounts and choose cores, shaders and controls. Keep this one on your home network. |

Both services use the same Linux AMD64 Docker image. A Windows Server edition is coming soon. Your games stay in read-only folders. Settings, artwork and saves live outside the containers so you can [update without starting over](docs/public-wiki/Backup-and-Upgrades.md).

## Start with one game

**[Open Setup Builder](https://emuhub.tv/setup/)**, choose your systems and download `compose.yml`. Leave that tab open to create your account. For a NAS, enter its private IP before generating the file.

Prefer a standard file? **[Copy the Docker stack](docs/public-wiki/Setup-Builder.md)** and save it as `compose.yml`, or download one of these files. For public access, follow the [proxy setup guide](docs/public-wiki/Reverse-Proxy.md).

| Stack | NES & SNES | All 78 systems |
| --- | --- | --- |
| **Home network** · Admin + Web Player, no proxy | [LAN starter](https://raw.githubusercontent.com/gr33k/emuhub/main/docs/public-wiki/examples/compose.lan.yml) | [All systems, no proxy](https://raw.githubusercontent.com/gr33k/emuhub/main/docs/public-wiki/examples/compose.lan.all.yml) |
| **Public Web Player** · Admin + Web Player + Nginx Proxy Manager | [Proxy starter](https://raw.githubusercontent.com/gr33k/emuhub/main/docs/public-wiki/examples/compose.proxy-manager.yml) | [Full stack, all systems](https://raw.githubusercontent.com/gr33k/emuhub/main/docs/public-wiki/examples/compose.proxy-manager.all.yml) |

For a home network:

1. Replace `/mnt/games/nes` and `/mnt/games/snes` on the left with full paths to your game folders. Keep `/roms/nes:ro` and the other container paths as they are.
2. Keep the default ports, or use the [Setup Builder](https://emuhub.tv/setup/) to choose your own. If you change `8080:80` by hand, set `FRONTEND_PUBLIC_PORT` under `management` to match the first number.
3. Start EmuHub in that folder. Docker pulls the image automatically:

```sh
docker compose up -d
```

Return to the Builder and click **Open Admin** within an hour. Choose a username and password. Using a standard file instead? Save [emuhub.sh](https://raw.githubusercontent.com/gr33k/emuhub/main/scripts/release/emuhub.sh) beside `compose.yml` and run `sh emuhub.sh start` on Linux to start both services and print a private 15-minute link. [First sign-in help](docs/public-wiki/Installation.md#first-sign-in-only).

Run **ROM Scanner**, then visit **Web Player** at `http://localhost:8080`. From another device, use your server's LAN address instead of `localhost`.

[Installation guide](docs/public-wiki/Installation.md) · [Optional HTTPS with Nginx Proxy Manager](docs/public-wiki/Reverse-Proxy.md)

## At the wheel

| Browse | Select | Go back | Search | In-game menu |
| :---: | :---: | :---: | :---: | :---: |
| Arrow keys | Enter | Esc | `/` | Guide or Select + Start |

<p align="center"><a href="https://emuhub.tv/assets/help-controls-16b40572.jpg"><img src="https://emuhub.tv/assets/help-controls-16b40572.jpg" width="760" alt="EmuHub Help showing keyboard shortcuts and the controller layout"></a></p>

[Open the full-size keyboard and controller reference](https://emuhub.tv/assets/help-controls-16b40572.jpg)

Open **Help → System controls** to see the layout for the game you're playing. [Controller mappings](docs/public-wiki/Controls.md), [cloud saves](docs/public-wiki/Saves-and-Accounts.md) and [RetroAchievements](docs/public-wiki/Achievements-and-Cheats.md) vary by game and core.

## Help and contributions

[Game formats and BIOS](docs/public-wiki/Systems.md) · [Artwork and previews](docs/public-wiki/Library-and-Media.md) · [Troubleshooting](docs/public-wiki/Troubleshooting.md) · [Report a bug](https://github.com/gr33k/emuhub/issues/new/choose) · [Build instructions](BUILD.md) · [Developer guide](docs/public-wiki/Developer-Guide.md)

Bring your own games and required firmware. EmuHub does not include a ROM or BIOS collection. [GPL-3.0-only](LICENSE.md) covers original EmuHub code. [Third-party components and artwork](docs/public-wiki/Ownership-and-Legal.md) retain their own terms.
