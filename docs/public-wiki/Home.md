<a href="https://emuhub.tv/assets/retro-paradise-lockup.webp"><img src="https://emuhub.tv/assets/retro-paradise-lockup.webp" width="300" alt="EmuHub Retro Paradise"></a>

# EmuHub v1 Beta

**[Setup Builder](https://emuhub.tv/setup/) · [Copy the Docker stack](Setup-Builder.md) · [First game](First-Game.md) · [Docker Hub](https://hub.docker.com/r/gr33k420/emuhub) · [Downloads](https://github.com/gr33k/emuhub/releases/tag/v0.1.0-beta.2) · [Release notes](Release-Status.md)**

Keep your collection on your own server, from Game Boy cartridges to PlayStation 3 and Nintendo Switch 2 games. Scan your folders once, then browse by system, search by title or jump straight to your favorites.

## Where can I play?

| Where to play | Systems | Availability |
| --- | --- | --- |
| **[Web Player](Frontend.md)** | Arcade, NES, SNES, Genesis, DOS, PlayStation, Nintendo 64, Nintendo DS [and more](Client-Core-Matrix.md#web-player) | 65 systems in your browser. No separate app needed. |
| **Web beta** | [Dreamcast](System-dreamcast.md) and [PSP](System-psp.md) | Performance varies by game and device. [GameCube](System-gamecube.md) is experimental. |
| **[Native clients](Clients.md)** | PS2, PS3, PS Vita, 3DS, GameCube, Wii, Wii U, Switch, Switch 2, Xbox, Xbox 360 and the classics. [Full system list](Client-Core-Matrix.md#native-clients) | PS5 Beta and Windows Pre-alpha are private. Switch and Switch 2 aren't in the Windows installer. |
| **[PS4 and PS5 games](Client-Core-Matrix.md#ps4-and-ps5-games)** | Compatible games installed on a PS5 run on the console itself. | Windows emulation is experimental and isn't included in the installer. |

[All 78 systems](Systems.md) · [Find an emulator](Cores.md) · [Choose a player](Clients.md) · [PS5 guide](PS5-Client.md) · [Windows guide](Windows-Desktop.md)

## Running your server

One Linux AMD64 Docker image runs two services. Bring your own games and any required BIOS files.

| Open | What to do there |
| --- | --- |
| **[Admin](Administration.md)** · port `3000` | Set up your account, scan games, add artwork and choose emulators. Keep this on your home network. |
| **[Web Player](Frontend.md)** · port `8080` | Browse the wheel, find a game, check the controls and play. No desktop app needed. |

## Choose your setup

| I want to… | Start here |
| --- | --- |
| Try one game on my LAN | [First game, step by step](First-Game.md) · [Download the NES/SNES starter](https://raw.githubusercontent.com/gr33k/emuhub/main/docs/public-wiki/examples/compose.lan.yml) |
| Connect my existing collection | [Full installation](Installation.md) · [Folder examples](Configuration-and-Paths.md) · [Copy the stack](Setup-Builder.md) |
| Reach my player over HTTPS | [Nginx Proxy Manager](Reverse-Proxy.md) |
| Back up or update your server | [Linux helper and Docker Desktop steps for Windows and Mac](Backup-and-Upgrades.md) |

## Player guides

| Library | Playing | Help |
| --- | --- | --- |
| [Scan games and add artwork](Library-and-Media.md) | [Keyboard and controller maps](Controls.md) | [Fix a launch problem](Troubleshooting.md) |
| [BIOS and firmware](BIOS-and-Firmware.md) | [In-game menu](Player-Menu.md) | [Browser compatibility history](Web-Qualification.md) |
| [DOS and ScummVM](DOS-and-ScummVM.md) | [Accounts and saves](Saves-and-Accounts.md) | [Web and native compatibility](Client-Core-Matrix.md) |
| [Nintendo 3DS](Nintendo-3DS.md) | [RetroAchievements and cheats](Achievements-and-Cheats.md) | [Report a bug](https://github.com/gr33k/emuhub/issues) |

## Which button was jump?

In the Web Player, open **Help → System controls**. Pick your system, core and controller. The diagram changes with your selection.

[![Where to find your button map in EmuHub Help](https://emuhub.tv/assets/help-system-controls-9de00e8a.jpg)](https://emuhub.tv/assets/help-system-controls-9de00e8a.jpg)

[Open the full-size controller diagram](https://emuhub.tv/assets/help-system-controls-9de00e8a.jpg) · [Keyboard and gamepad controls](Controls.md)

[Website](https://emuhub.tv/) · [Source](https://github.com/gr33k/emuhub) · [Developer guide](Developer-Guide.md) · [Licenses](Ownership-and-Legal.md)
