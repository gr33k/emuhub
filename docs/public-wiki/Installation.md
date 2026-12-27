# Install EmuHub with Docker

**[Copy the home network stack](Setup-Builder.md)** or [download compose.yml](https://raw.githubusercontent.com/gr33k/emuhub/main/docs/public-wiki/examples/compose.lan.yml). Already have a collection? [Get all 78 system paths](https://raw.githubusercontent.com/gr33k/emuhub/main/docs/public-wiki/examples/compose.lan.all.yml) and delete the lines you don't need.

Both containers use `gr33k420/emuhub:beta` from Docker Hub. Linux AMD64 is the tested host. No source checkout, build or Docker Hub login required.

1. Save the file as `compose.yml` in a new folder.
2. Edit the **left side** of your ROM mappings and ports. For example, use `"/games/Super Nintendo:/roms/snes:ro"` or change `"8080:80"` to `"8090:80"`. Leave the right side alone.
3. In that folder run:

```sh
docker compose pull
docker compose up -d
```

| Open | Default address |
| --- | --- |
| Admin first | http://localhost:3000 |
| Web Player | http://localhost:8080 |

From another device, use the Docker host's LAN address instead of `localhost`. Keep both ports private. Keep `config` and `data` when you [update](Backup-and-Upgrades.md).

## First run

On an empty installation the frontend can open before the emulator finishes downloading. Give it time to finish. If the first game cannot start, check `docker compose logs --tail 60 frontend` for download errors before restarting. Keep the same data and configuration folders when you update.

Wait until Admin shows the first-account form. Opening it creates the one-time token. Keep it private.

1. Open **Management** first. For a brand-new installation, get the one-time setup token from your server:

   ```sh
   docker compose exec -T management cat /config/secrets/account-bootstrap.token
   ```

   Paste it into Management and create your administrator account. The file is removed after setup. If you already have an account, sign in instead. Do not delete your configuration to regenerate the token.
2. In **ROM Scanner**, select a system, set its container path, and scan one small library.
3. In **BIOS**, add the files required by that system/core.
4. For artwork, add your ScreenScraper account in **Settings → Credentials** and run **Media Scraper**. You can skip this and play first.
5. Open the frontend, launch one known-good game, check sound and controls, then exit and verify its save.
6. Back up the persistent folders before a larger import.

## Check the installation

Once you have exited the game and no scans are running, run `docker compose restart frontend management`. Wait for both pages to respond, then check that your game and settings are still there.

| Symptom | First thing to check |
| --- | --- |
| Image not found or access denied | Run `docker compose config --images` and check the tag against the release notes. Check whether an old `.env` overrides the image. |
| No games found | For the starter, check that `docker compose exec -T management ls /roms/nes` lists your game. If not, correct the folder on the left of the mount and run `docker compose up -d` again. |
| The library opens but the game does not | Confirm Web support, check [BIOS requirements](BIOS-and-Firmware.md), and allow the initial runtime download to finish. |
| Settings disappeared | Check that you started Compose in the original folder. Keep the old config and data folders until you have [verified your backup](Backup-and-Upgrades.md). |

For another browser, use the player URL and [sign in with a player account](Pair-a-Device.md). No native installer is included.

Optional cores are installed and enabled in **Settings > Emulators** after the server starts. Adding a ROM mount does not install a core or prove a game is playable. Check the [client/core matrix](Client-Core-Matrix.md) and your system's page for current routing and test limits.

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
