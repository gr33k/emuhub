# Install with Docker

**Before you start:** [gr33k420/emuhub](https://hub.docker.com/r/gr33k420/emuhub) is the stable image location. No public version is available yet. Use the exact image reference from a published release when available. The private test repository is not a public download. See [release status](Release-Status.md).

## Start with one game

For your first test, use the LAN starter on a trusted network. It runs two services from one image: **Web Player** on port 8080 and **Management** on port 3000. You do not need a domain, proxy, Docker Hub publishing token or separate Admin image.

Create one folder for your installation. The LAN starter expects this layout:

```text
emuhub/
  compose.yml       # One template from the table below
  .env              # The image reference, not an access token
  config/           # Keep this folder across updates
  data/             # Keep this folder across updates
  roms/
    nes/            # Put one authorized NES game here
    snes/
```

On Windows, enable file extensions in Explorer so the files do not become `.env.txt` or `compose.yml.txt`. Run the commands below from the folder containing `compose.yml`. The tested private build is Linux AMD64; these instructions do not install a native Windows service.

## Pick your host

| Host | First step | Folder advice |
| --- | --- | --- |
| Linux server / NAS | Install Docker Engine and the Compose plugin from your distribution's supported instructions. Confirm `docker compose version`. | Use a dedicated folder with space for `config`, `data`, and your own ROMs. Give the Docker user access to it. |
| Windows 10/11 | Install Docker Desktop with the WSL 2 backend, start it, then confirm `docker compose version` in PowerShell. | Put the stack in a normal local folder such as `C:\\EmuHub`; keep game files on a drive available to Docker Desktop. |
| macOS | Install Docker Desktop, start it, then confirm `docker compose version` in Terminal. | Use a folder Docker Desktop can access. macOS works as a server, though an always-on Linux/NAS host is usually simpler. |

Docker installation is not bundled with EmuHub. Use the [official Docker Engine guide](https://docs.docker.com/engine/install/) or [Docker Desktop guide](https://docs.docker.com/desktop/) for your host. You supply authorized games and any required firmware; they are not part of the image.

## Choose one stack

| Where you play | All 78 systems | Small starter (NES and SNES) |
| --- | --- | --- |
| Trusted home network, no proxy | [LAN template](examples/compose.lan.all.yml) | [LAN starter](examples/compose.lan.yml) |
| Public player with HTTPS, private admin | [Nginx Proxy Manager template](examples/compose.proxy-manager.all.yml) | [Proxy starter](examples/compose.proxy-manager.yml) |

Save the raw YAML as `compose.yml` in an empty directory. Use only one template. Both services share one image, writable `./config` and `./data`, and read-only game folders. No source checkout or build is needed for a published release. Set `EMUHUB_IMAGE` once. Both services use that image, so you do not need a separate Admin download. Use a template here rather than the development stack at the repository root.

For each system, the path before the first colon is **your folder**. For example, change `./roms/snes:/roms/snes:ro` to `/games/SuperNintendo:/roms/snes:ro` to use an existing library. Keep the container path and `:ro`. Remove unused lines or let the [setup builder](Setup-Builder.md) select just your systems. Empty folders do not install games or cores. Native-only systems can be scanned without being playable in a browser.

## LAN first: no reverse proxy

Create a private `.env` next to `compose.yml`. Replace VERSION with the published tag or paste the full release digest reference instead. Do not use VERSION literally or assume a `latest` tag exists.

```dotenv
EMUHUB_IMAGE=gr33k420/emuhub:VERSION
```

For the proxy stack, use the [proxy settings and startup steps](Reverse-Proxy.md) instead of the LAN steps below. For LAN, put a game in its folder, for example `roms/nes`. Missing relative mount directories are created at startup, so check your paths first.

On Linux or macOS, from that folder:

```sh
mkdir -p config data roms/nes roms/snes
docker compose config --quiet
docker compose pull
docker compose up -d
docker compose ps
```

On Windows PowerShell, from that folder:

```powershell
New-Item -ItemType Directory -Force config, data, roms/nes, roms/snes | Out-Null
docker compose config --quiet
docker compose pull
docker compose up -d
docker compose ps
```

Open `http://YOUR-SERVER-LAN-IP:8080` for the wheel and `http://YOUR-SERVER-LAN-IP:3000` for Management. The host itself can use `localhost`. Do **not** forward either HTTP port on your router or expose Management publicly. LAN HTTP is the simplest first-run path, but a remote browser visiting a private IP over HTTP is not a secure context; some browser features and threaded cores need trusted HTTPS.

If you need LAN HTTPS, choose that mode in the setup builder. EmuHub can generate a local certificate and listen on 8443/3443 without a proxy. Each browser/device must trust that certificate once through its normal OS trust store. A self-signed certificate cannot be simultaneously untrusted and warning-free; do not click through warnings as the recommended setup.

## Public access: optional proxy stack

Use the [full Nginx Proxy Manager template](examples/compose.proxy-manager.all.yml) or the [small starter](examples/compose.proxy-manager.yml). Follow [reverse proxy setup](Reverse-Proxy.md) for your domain, proxy login and certificate. Never expose either administration port to the internet.

If you already have a trusted HTTPS proxy, use the [Nginx example](examples/compose.nginx.yml) as a reference instead of starting another proxy. Direct public HTTPS without a reverse proxy is **not a qualified quick-start path**: the current built-in listener's certificate handling is designed for self-signed LAN use, not automatic public certificate issuance.

## First run

On an empty installation the frontend can open before the emulator finishes downloading. Give it time to finish. If the first game cannot start, check `docker compose logs --tail 60 frontend` for download errors before restarting. Keep the same data and configuration folders when you update.

**Which token?** The setup token below creates the first EmuHub administrator. It is not a Docker Hub access token. You do not need a publisher's credentials to install a public image. Never share either token or include them in a bug report.

1. Open **Management** first. For a brand-new installation, get the one-time setup token from your server:

   ```sh
   docker compose exec -T management cat /config/secrets/account-bootstrap.token
   ```

   Paste it into Management and create your administrator account. The file is removed after setup. If you already have an account, sign in instead. Do not delete your configuration to regenerate the token.
2. In **ROM Scanner**, select a system, set its container path, and scan one small library.
3. In **BIOS**, add the files required by that system/core.
4. In **Configs**, check the selected core and its options. In **Media Scraper**, enter your own ScreenScraper account when using that provider. EmuHub supplies only the application developer identity; it does not bundle your account.
5. Open the frontend, launch one known-good game, check sound and controls, then exit and verify its save.
6. Back up the persistent folders before a larger import.

## Check the installation

Once you have exited the game and no scans are running, run `docker compose restart frontend management`. Wait for both pages to respond, then check that your game and settings are still there.

| Symptom | First thing to check |
| --- | --- |
| Image not found or access denied | Confirm a release exists, check `docker compose config --images` against the release notes and replace any literal VERSION placeholder. |
| No games found | For the starter, check that `docker compose exec -T management ls /roms/nes` lists your game. If not, correct the folder on the left of the mount and run `docker compose up -d` again. |
| The library opens but the game does not | Confirm Web support, check [BIOS requirements](BIOS-and-Firmware.md), and allow the initial runtime download to finish. |
| Settings disappeared | Check that you started Compose in the original folder. Keep the old config and data folders until you have [verified your backup](Backup-and-Upgrades.md). |

To add a supported native client, follow [Pair a device](Pair-a-Device.md) on the same LAN. In Management, enable the household profile picker under **Settings > Users**, select visible profiles and create a one-use code. LAN discovery under **Settings > Network** is optional; a direct LAN HTTPS address works when discovery does not. Pairing does not replace browser password login.

Optional cores are installed and enabled in **Settings > Emulators** after the server starts. Adding a ROM mount does not install a core or prove a game is playable. Check the [client/core matrix](Client-Core-Matrix.md) and your system's page for current routing and test limits.

## Source builds

Build on a capable server. The Dockerfile requires BuildKit secret IDs `screenscraper_dev_id`, `screenscraper_dev_pass`, and `screenscraper_softname`. Keep their source files outside Git. They are compiled into a server-only credential helper, not stored in source, build arguments or image environment. **Obfuscation is not secrecy:** anyone with the image can ultimately recover a credential used by that image. The release check must inspect the final image and history for accidental plaintext, verify no user login is bundled, and confirm the developer account's distribution and rotation plan before publishing.

Do not disable those requirements or reuse someone else's credentials to get a build past the gate. Developer build details and release checks are in [Developer guide](Developer-Guide.md).
