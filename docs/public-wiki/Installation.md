# Install EmuHub with Docker

**[Open Setup Builder](https://emuhub.tv/setup/)**, choose your systems, then select **Generate Compose** and **Download**. Leave that tab open. Keep **This computer** for a local install. For a separate server, choose **NAS or another computer** and enter its private IP before generating the file.

Both containers use `gr33k420/emuhub:beta` from Docker Hub. Linux AMD64 is the tested host. No source checkout, build or Docker Hub login required.

`:latest` follows `:beta`, not `:nightly`. If you want to try upcoming changes, see [Docker tags and nightly setup](Backup-and-Upgrades.md#docker-tags).

Prefer to copy a file? [View all four stacks](Setup-Builder.md) and use the terminal option below for first sign-in.

1. Save the file as `compose.yml` in a new folder.
2. Edit the **left side** of your ROM mappings, for example `"/games/Super Nintendo:/roms/snes:ro"`. Keep the default ports unless they’re in use. For a custom player port, use `"8090:80"` under `frontend` and `FRONTEND_PUBLIC_PORT: "8090"` under the LAN example’s `management` settings.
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

**Using the Builder?** Return to the tab that generated your file and choose **Open Admin** within one hour. Enter a username, choose a password of at least 10 characters and select **Create administrator**. Keep the link private. Once an account exists, EmuHub only offers sign-in.

<details>
<summary>Using a standard Compose file, or closed the Builder? Get a private link from the terminal</summary>

Save [emuhub.sh](https://raw.githubusercontent.com/gr33k/emuhub/main/scripts/release/emuhub.sh) beside `compose.yml`. On your Linux Docker host, run this **instead of** `docker compose up -d` or after startup:

```sh
sh emuhub.sh start
```

Open the link it prints within 15 minutes. If EmuHub runs on another machine, replace `SERVER_IP` with its private IPv4 address and run `sh emuhub.sh start SERVER_IP` there instead. A local-only Admin port stays local. Don't share the link or terminal output. Run the same command again if it expires.

</details>

<details>
<summary>Manual setup without the Builder or script</summary>

Open Admin on port 3000. On the Docker host, open `config/secrets/account-bootstrap.token` in the installation folder as an administrator. Paste the code into the form. EmuHub removes the file after setup.

If you can't open the file, run this from the folder containing `compose.yml` after opening Admin:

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

For a first game on the same computer, use the defaults. For another device on your network, some Web Player cores need HTTPS. You don't need a reverse proxy:

1. In [Setup Builder](Setup-Builder.md), select **LAN / HTTPS** under Advanced. Enter the Docker host's stable LAN address, not a container address.
2. Start the stack. Both services share one certificate in the config folder. Copy only `tls/emuhub-local.crt` from that folder to each device that needs it. Never share the `.key` file.
3. Verify the certificate against the copy on the server before trusting it on the device. Open `https://YOUR-SERVER:8443` for the Web Player or `https://YOUR-SERVER:3443` for Admin. Use the address you entered in setup and the ports you published. Check that the browser shows no certificate warning.

Keep the config folder when updating. A change to the server address can require a new certificate. Native clients that use device pairing need direct LAN HTTPS and their own trust check; trusting a browser doesn't pair a console.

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
