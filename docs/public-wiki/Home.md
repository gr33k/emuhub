<a href="https://emuhub.tv/assets/retro-paradise-lockup.webp"><img src="https://emuhub.tv/assets/retro-paradise-lockup.webp" width="300" alt="EmuHub Retro Paradise"></a>

# EmuHub v1 Beta

**[Start here: first game](First-Game.md) · [Docker Hub](https://hub.docker.com/r/gr33k420/emuhub) · [Downloads](https://github.com/gr33k/emuhub/releases/tag/v0.1.0-beta.2) · [What's been tested](Release-Status.md)**

EmuHub turns a folder of games on your server into a library you can play in a browser. You bring the games and any required BIOS files. One Linux AMD64 image runs two services:

| Open | What to do there |
| --- | --- |
| **[Admin](Administration.md)** · port `3000` | Set up your account, scan games, add artwork and choose emulators. Keep this on your home network. |
| **[Web Player](Frontend.md)** · port `8080` | Browse the wheel, find a game, check the controls and play. No desktop app needed. |

## Choose your setup

| I want to… | Start here |
| --- | --- |
| Try one game on my LAN | [First game, step by step](First-Game.md) · [Download the NES/SNES starter](https://github.com/gr33k/emuhub/releases/download/v0.1.0-beta.2/compose.lan.yml) |
| Connect my existing collection | [Full installation](Installation.md) · [Folder examples](Configuration-and-Paths.md) · [Custom Compose builder](Setup-Builder.md) |
| Reach my player over HTTPS | [Nginx Proxy Manager](Reverse-Proxy.md) |
| Back up or update your server | [Linux helper and Docker Desktop steps for Windows and Mac](Backup-and-Upgrades.md) |

## Will my games work?

[Browse 78 systems](Systems.md) for file extensions, BIOS names and default cores. [Look up a core](Cores.md) to see which systems use it. The 139 IDs include alternatives, native providers and achievement variants. They aren't 139 separate downloads.

If a game says **Native**, you can browse it here but need a compatible app to play it.

**Windows Server support is coming soon.** For now, the tested setup is Docker on Linux AMD64.

## Upcoming native clients

Coming soon: the [PS5 client](PS5-Client.md) for jailbroken consoles. We’re testing it privately on firmware **4.03**. See [all native clients](Clients.md) for Windows, phones, tablets and TVs. The beta includes the Web Player and Admin. Native apps will be released separately.

| Library | Playing | Help |
| --- | --- | --- |
| [Scan games and add artwork](Library-and-Media.md) | [Keyboard and controller maps](Controls.md) | [Fix a launch problem](Troubleshooting.md) |
| [BIOS and firmware](BIOS-and-Firmware.md) | [In-game menu](Player-Menu.md) | [Browser test results](Web-Qualification.md) |
| [DOS and ScummVM](DOS-and-ScummVM.md) | [Accounts and saves](Saves-and-Accounts.md) | [Client and core matrix](Client-Core-Matrix.md) |
| [Nintendo 3DS](Nintendo-3DS.md) | [RetroAchievements and cheats](Achievements-and-Cheats.md) | [Report a bug](https://github.com/gr33k/emuhub/issues) |

## Which button was jump?

In the Web Player, open **Help → System controls**. Pick your system, core and controller. The diagram changes with your selection.

[![Where to find your button map in EmuHub Help](https://emuhub.tv/assets/help-system-controls-9de00e8a.jpg)](https://emuhub.tv/assets/help-system-controls-9de00e8a.jpg)

[Open the full-size controller diagram](https://emuhub.tv/assets/help-system-controls-9de00e8a.jpg) · [Keyboard and gamepad controls](Controls.md)

[Website](https://emuhub.tv/) · [Source](https://github.com/gr33k/emuhub) · [Developer guide](Developer-Guide.md) · [Licenses](Ownership-and-Legal.md)
