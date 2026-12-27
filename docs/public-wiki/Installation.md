# Install EmuHub with Docker

**[Copy the home network stack](Setup-Builder.md)** or [download compose.yml](https://raw.githubusercontent.com/gr33k/emuhub/main/docs/public-wiki/examples/compose.lan.yml). Already have a collection? [Get all 78 system paths](https://raw.githubusercontent.com/gr33k/emuhub/main/docs/public-wiki/examples/compose.lan.all.yml) and delete the lines you don't need.

Both containers use `gr33k420/emuhub:beta` from Docker Hub. Linux AMD64 is the tested host. No source checkout, build or Docker Hub login required.

1. Save the file as `compose.yml` in a new folder.
2. Edit the **left side** of your ROM mappings and ports. For example, use `"/games/Super Nintendo:/roms/snes:ro"` or change `"8080:80"` to `"8090:80"`. Leave the right side alone.
3. In that folder run this one command. Docker downloads the image on first start:

```sh
docker compose up -d
```

| Open | Default address |
| --- | --- |
| Admin first | http://localhost:3000 |
| Web Player | http://localhost:8080 |

From another device, use the Docker host's LAN address instead of `localhost`. Keep both ports private. Keep `config` and `data` when you [update](Backup-and-Upgrades.md).

## First run

### First sign-in only

1. Open **Admin** on port **3000**. Wait for the setup form. If you already have an account, sign in instead.
2. On the Docker host, open `config/secrets/account-bootstrap.token` inside your EmuHub folder as an administrator. Copy the single line of text.
3. Paste it into the form and create your account. Keep the code private. EmuHub removes the file after setup.

<details>
<summary>Can't open the file? Show the terminal command</summary>

From the folder containing `compose.yml`, run this once after opening Admin. It just shows your setup code.

```sh
docker compose exec -T management cat /config/secrets/account-bootstrap.token
```

Don't change the file permissions or share the output.

</details>

In **ROM Scanner**, select a system, scan its folder and open the Web Player. Some games require [BIOS files](BIOS-and-Firmware.md). You can add artwork later.

<details>
<summary>Advanced: check the installation or troubleshoot missing games</summary>

If a game doesn't start, give the first runtime download time to finish. Check `docker compose logs --tail 60 frontend` for errors.

Once you have exited the game and no scans are running, run `docker compose restart frontend management`. Wait for both pages to respond, then check that your game and settings are still there.

| Symptom | First thing to check |
| --- | --- |
| Image not found or access denied | Run `docker compose config --images` and check the tag against the release notes. Check whether an old `.env` overrides the image. |
| No games found | For the starter, check that `docker compose exec -T management ls /roms/nes` lists your game. If not, correct the folder on the left of the mount and run `docker compose up -d` again. |
| The library opens but the game does not | Confirm Web support, check [BIOS requirements](BIOS-and-Firmware.md), and allow the initial runtime download to finish. |
| Settings disappeared | Check that you started Compose in the original folder. Keep the old config and data folders until you have [verified your backup](Backup-and-Upgrades.md). |

For another browser, use the player URL and [sign in with a player account](Pair-a-Device.md). No native installer is included.

Optional cores are installed and enabled in **Settings > Emulators** after the server starts. Adding a ROM mount does not install a core or prove a game is playable. Check the [client/core matrix](Client-Core-Matrix.md) and your system's page for current routing and test limits.

</details>

## LAN first: no reverse proxy

Use the defaults for home play. Some browser features need HTTPS. For local HTTPS without a proxy, use the [advanced setup options](Setup-Builder.md) and trust the local certificate on each device.

<details>
<summary>Other hosts and remote access</summary>

### Pick your host

A native Windows Server edition is coming soon. The Windows instructions below are for Docker Desktop.

| Host | First step | Folder advice |
| --- | --- | --- |
| Linux server / NAS | Install Docker Engine and the Compose plugin from your distribution's supported instructions. Confirm `docker compose version`. | Use a dedicated folder with space for `config`, `data`, and your own ROMs. Give the Docker user access to it. |
| Windows 10/11 | Install Docker Desktop with the WSL 2 backend, start it, then confirm `docker compose version` in PowerShell. | Put the stack in a normal local folder such as `C:\\EmuHub`; keep game files on a drive available to Docker Desktop. |
| macOS | Install Docker Desktop, start it, then confirm `docker compose version` in Terminal. | Use a folder Docker Desktop can access. macOS works as a server, though an always-on Linux/NAS host is usually simpler. |

Docker installation is not bundled with EmuHub. Use the [official Docker Engine guide](https://docs.docker.com/engine/install/) or [Docker Desktop guide](https://docs.docker.com/desktop/) for your host. You supply authorized games and any required firmware; they are not part of the image.

For public access, follow [Nginx Proxy Manager](Reverse-Proxy.md). Only proxy the Web Player, not Admin.

</details>
