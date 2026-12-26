<p align="center">
  <a href="https://emuhub.tv/assets/retro-paradise-lockup.webp"><img src="https://emuhub.tv/assets/retro-paradise-lockup.webp" width="640" alt="EmuHub Retro Paradise"></a>
</p>

<h1 align="center">EmuHub</h1>
<p align="center">Your games live on your server. Pick one from the wheel and play in a browser.</p>
<p align="center">
  <a href="docs/public-wiki/Installation.md"><strong>Install with Docker</strong></a> &nbsp;·&nbsp;
  <a href="docs/public-wiki/Systems.md">Systems</a> &nbsp;·&nbsp;
  <a href="docs/public-wiki/Controls.md">Controls</a> &nbsp;·&nbsp;
  <a href="docs/public-wiki/Home.md">Player &amp; Admin guide</a> &nbsp;·&nbsp;
  <a href="docs/public-wiki/Backup-and-Upgrades.md">Back up &amp; update</a> &nbsp;·&nbsp;
  <a href="docs/public-wiki/Release-Status.md">Release notes</a>
</p>

**[EmuHub v1 Beta](https://github.com/gr33k/emuhub/releases/tag/v0.1.0-beta.2)** · Linux AMD64 · `gr33k420/emuhub:beta` · [Wiki](https://github.com/gr33k/emuhub/wiki) · [What we tested](docs/public-wiki/Release-Status.md)

**Windows Server support is coming soon.** For now, the tested setup is Docker on Linux AMD64.

## Coming to the couch

Coming soon: the [PS5 client](docs/public-wiki/PS5-Client.md) for jailbroken consoles. We’re testing it privately on firmware **4.03**. We've browsed the wheel and launched games on a real PS5, including *1941: Counter Attack* and *Borderlands 2*. There's no public PS5 download yet.

[Follow native client development](docs/public-wiki/Clients.md). Windows desktop and iOS are the next planned ports. Android is on the roadmap, with native app testing planned for Fire TV and LG webOS. A Mac app is under consideration.

## One server, two doors

| Open | What you'll find |
| --- | --- |
| **[Web Player](docs/public-wiki/Frontend.md)** · port `8080` | Browse system and game wheels, watch previews, search your library and launch supported games. No separate player download. |
| **[Admin](docs/public-wiki/Administration.md)** · port `3000` | Scan your folders, fetch artwork, set up accounts and choose cores, shaders and controls. Keep this one on your home network. |

Both services use the same Docker image. Your games stay in read-only folders. Settings, artwork and saves live outside the containers so you can [update without starting over](docs/public-wiki/Backup-and-Upgrades.md).

## Start with one game

You can alphabetize the entire collection later. We both know you will.

1. **Choose a template** below and follow the [Docker setup guide](docs/public-wiki/Installation.md). Start with the LAN version if you're playing at home.
2. **Add a game you own.** For the starter template, put an NES game in `roms/nes` or an SNES game in `roms/snes`. Open Admin, create the first administrator account and run **ROM Scanner**.
3. **Play.** Open Web Player, choose the system and select your game. Try the controls, make a save if the game supports it, then exit and reopen it before scanning the rest.

| Docker Compose | NES & SNES starter | All 78 system folders |
| --- | --- | --- |
| Home network | [LAN starter](docs/public-wiki/examples/compose.lan.yml) | [LAN full](docs/public-wiki/examples/compose.lan.all.yml) |
| Nginx Proxy Manager | [HTTPS starter](docs/public-wiki/examples/compose.proxy-manager.yml) | [HTTPS full](docs/public-wiki/examples/compose.proxy-manager.all.yml) |

Already have folders on a NAS? [Build a Compose file with your own paths](docs/public-wiki/Setup-Builder.md). For remote play, [set up HTTPS](docs/public-wiki/Reverse-Proxy.md) for **Web Player only**.

## At the wheel

| Browse | Select | Go back | Search | In-game menu |
| :---: | :---: | :---: | :---: | :---: |
| Arrow keys | Enter | Esc | `/` | Guide or Select + Start |

<p align="center"><a href="https://emuhub.tv/assets/help-controls-16b40572.jpg"><img src="https://emuhub.tv/assets/help-controls-16b40572.jpg" width="760" alt="EmuHub Help showing keyboard shortcuts and the controller layout"></a></p>

[Open the full-size keyboard and controller reference](https://emuhub.tv/assets/help-controls-16b40572.jpg)

Open **Help → System controls** to see the layout for the game you're playing. [Controller mappings](docs/public-wiki/Controls.md), [cloud saves](docs/public-wiki/Saves-and-Accounts.md) and [RetroAchievements](docs/public-wiki/Achievements-and-Cheats.md) vary by game and core.

## Where to go next

- **A game is missing:** check [formats and BIOS requirements](docs/public-wiki/Systems.md), then [scan the library and add artwork](docs/public-wiki/Library-and-Media.md).
- **A game says Native:** the library can list games the browser can't run. Check [native client availability](docs/public-wiki/Clients.md) before installing anything.
- **Something broke:** start with [troubleshooting](docs/public-wiki/Troubleshooting.md). [Report a bug](https://github.com/gr33k/emuhub/issues/new/choose) with the version, browser, system, core and steps to reproduce it. Leave out tokens, private logs and game files.
- **Working on EmuHub:** see the [build notes](BUILD.md) and [developer guide](docs/public-wiki/Developer-Guide.md).

Bring your own games and required firmware. EmuHub does not include a ROM or BIOS collection. [GPL-3.0-only](LICENSE.md) covers original EmuHub code. [Third-party components and artwork](docs/public-wiki/Ownership-and-Legal.md) retain their own terms.
