# EmuHub v1 Beta

[Install with Docker](Installation.md) · [Docker Hub](https://hub.docker.com/r/gr33k420/emuhub) · [Setup files](https://github.com/gr33k/emuhub/releases/tag/v0.1.0-beta.2)

[What changed in each beta and nightly build](https://github.com/gr33k/emuhub/blob/main/CHANGELOG.md)

## What’s included

**Web Player** lets you browse your library by system, watch gameplay previews and launch supported games from your browser. Sign in for [synced saves](Saves-and-Accounts.md) and link [RetroAchievements](Achievements-and-Cheats.md) for supported games.

**Admin** scans your folders, manages accounts and downloads artwork. Choose a core, controls and shaders for each system. The Docker image includes 74 core files. Additional assets can download during setup.

## Where games run

| Where to play | Systems | Availability |
| --- | --- | --- |
| **[Web Player](Frontend.md)** | Arcade, NES, SNES, Genesis, DOS, PlayStation, Nintendo 64, Nintendo DS and more | Play in a desktop browser with the included Web Player. |
| **Web beta** | [Dreamcast](System-dreamcast.md) and [PSP](System-psp.md) | Play in your browser. Performance varies by game and device. |
| **[Native beta](Clients.md)** | PS2, PS3, PS Vita, 3DS, Wii, Wii U, Switch, Switch 2, Xbox and Xbox 360 | Browse in the Web Player. Play with a compatible native app. Support varies by device. |
| **Native beta / experimental Web** | [GameCube](System-gamecube.md) | Native beta recommended. Browser play is experimental. |

[Browse all 78 systems](Systems.md) · [Choose a player](Clients.md) · [Browser compatibility history](Web-Qualification.md)

## Install or update

[Copy the home stack](Setup-Builder.md), edit your ports and game folders, then run `docker compose pull` and `docker compose up -d`. The starter already uses `gr33k420/emuhub:beta`. Docker’s `:latest` tag follows beta. [Nightly](Backup-and-Upgrades.md#optional-try-nightly) is a separate preview channel.

Docker on Linux AMD64 is the supported setup for this release. A native Windows Server edition is coming soon.

The [Windows desktop player](Windows-Desktop.md) is a separate app for playing games, not hosting them. It and the [PS5 client](PS5-Client.md) are in private testing. See [all native clients and release links](Clients.md).

Already installed? Follow the update guide to set up the helper and its `.env` file. Once everyone has finished playing, run `sh emuhub.sh update` from your Compose folder on Linux. The helper asks before stopping either service and verifies a backup before switching versions. [Update guide and Docker Desktop instructions](Backup-and-Upgrades.md)

To keep a particular build, follow [Docker Hub’s tag listing](https://hub.docker.com/r/gr33k420/emuhub/tags) and use its full digest instead of the moving tag, in the form `gr33k420/emuhub@sha256:<digest>`.

[Licenses and credits](Ownership-and-Legal.md) · [Get help](Troubleshooting.md)
