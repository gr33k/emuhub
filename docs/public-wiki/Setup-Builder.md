# Run EmuHub at home

**One file, two services.** Docker pulls `gr33k420/emuhub:beta` from Docker Hub. All you need is Docker with Compose and a game. No domain, reverse proxy or Docker Hub account required. Tested on Linux AMD64. [Compare beta, latest and nightly](Backup-and-Upgrades.md#docker-tags).

**[Open Setup Builder](https://emuhub.tv/setup/)** and pick your systems. **This computer** uses player port **8080** and Admin port **3000** by default. Change either port if needed. For a separate server, choose **NAS or another computer** and enter its private IP. Choose **Generate Compose**, then **Download**. Keep the tab open, skip to step 2 and return to **Open Admin** after startup. Use a new file for each installation.

Prefer a standard file? Choose one below. Use the terminal link in step 3 for your first sign-in.

| Stack | NES & SNES | All 78 systems |
| --- | --- | --- |
| **Home network** · Admin + Web Player, no proxy | [LAN starter](https://raw.githubusercontent.com/gr33k/emuhub/main/docs/public-wiki/examples/compose.lan.yml) | [All systems, no proxy](https://raw.githubusercontent.com/gr33k/emuhub/main/docs/public-wiki/examples/compose.lan.all.yml) |
| **Public Web Player** · Admin + Web Player + Nginx Proxy Manager | [Proxy starter](https://raw.githubusercontent.com/gr33k/emuhub/main/docs/public-wiki/examples/compose.proxy-manager.yml) | [Full stack, all systems](https://raw.githubusercontent.com/gr33k/emuhub/main/docs/public-wiki/examples/compose.proxy-manager.all.yml) |

The two LAN stacks need only your game paths and ports. For Nginx, expand **Use Nginx Proxy Manager** below for the required settings.

## 1. Copy this into `compose.yml`

Save this in a new folder on your Docker host. **Replace `/mnt/games/nes` and `/mnt/games/snes` with the full paths to your game folders.** Delete any ROM lines you don't need.

```yaml
# Home network. Change the game folders on the left. Remove systems you do not use.
x-emuhub-volumes: &emuhub-volumes
  - ./config:/config
  - ./data:/data

  # ROM folders: replace /mnt/games/... with full paths on your Docker host.
  # Keep the /roms/...:ro side unchanged. Delete any unused lines.
  - /mnt/games/nes:/roms/nes:ro
  - /mnt/games/snes:/roms/snes:ro

services:
  frontend:
    image: ${EMUHUB_IMAGE:-gr33k420/emuhub:beta}
    environment:
      SERVER_MODE: frontend
      FRONTEND_PORT: "80"
      LAN_HTTPS_ENABLED: "false"
    ports:
      - "8080:80"
    volumes: *emuhub-volumes
    restart: unless-stopped

  management:
    image: ${EMUHUB_IMAGE:-gr33k420/emuhub:beta}
    environment:
      SERVER_MODE: management
      MANAGEMENT_PORT: "3000"
      FRONTEND_PUBLIC_PORT: "8080"
      LAN_HTTPS_ENABLED: "false"
    ports:
      - "3000:3000"
    volumes: *emuhub-volumes
    restart: unless-stopped
```

## 2. Set your game paths and ports

Change only the **left side** of each game line. Use the path on the machine running Docker, not the path on your laptop. For example, if your SNES games live in `/games/Super Nintendo`, replace the SNES line with:

```yaml
  - "/games/Super Nintendo:/roms/snes:ro"
```

Keep `/roms/snes:ro` on the right. Check that the folder exists before starting or Docker may create an empty one. Both services read the same folder. Leave `./config` and `./data` in place for settings, saves and artwork.

The default ports are **3000** for Admin and **8080** for the player. The Builder sets both automatically. If you edit the file by hand, pair `"8090:80"` with `FRONTEND_PUBLIC_PORT: "8090"` under `management` so **Go to Frontend** opens the right port.

## 3. Start and play

In the folder containing `compose.yml`, run:

```sh
docker compose up -d
```

Docker pulls the image automatically on first start.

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

Run **ROM Scanner** in Admin. Open **Web Player** at [localhost:8080](http://localhost:8080) and pick a game.

On another device, replace `localhost` with your server's LAN address. Keep both ports on your home network. For PSP on another device, choose **Advanced > LAN / HTTPS** in the [Builder](https://emuhub.tv/setup/) before you download the file. Use the HTTPS player address and trust your server’s certificate on that device. On the Docker host itself, `http://localhost:8080` works for PSP with the default ports.

## Optional setups

<details>
<summary>Use Nginx Proxy Manager for a public Web Player</summary>

Use this **instead of** the LAN file if you own a domain and want to run a new proxy. If you already run a proxy, [connect it to the player](https://github.com/gr33k/emuhub/wiki/Reverse-Proxy#match-the-network-to-your-proxy) instead.

Save this as `compose.yml` and edit the game paths as above. [All 78 systems with a proxy](https://raw.githubusercontent.com/gr33k/emuhub/main/docs/public-wiki/examples/compose.proxy-manager.all.yml).

```yaml
# Public-hostname starter. Never publish the management or proxy-admin port.
# Set EMUHUB_IMAGE, EMUHUB_DOMAIN, NPM_ADMIN_EMAIL and NPM_ADMIN_PASSWORD in
# a private .env file. Choose an unused private subnet and a fixed proxy IP.
x-emuhub-volumes: &emuhub-volumes
  - ./config:/config
  - ./data:/data

  # ROM folders: replace /mnt/games/... with full paths on your Docker host.
  # Keep the /roms/...:ro side unchanged. Delete any unused lines.
  - /mnt/games/nes:/roms/nes:ro
  - /mnt/games/snes:/roms/snes:ro

x-emuhub-env: &emuhub-env
  LAN_HTTPS_ENABLED: "false"
  FRONTEND_PUBLIC_URL: https://${EMUHUB_DOMAIN:?Set a domain you control}
  TRUSTED_PROXY_IPS: ${EMUHUB_PROXY_IP:?Choose the proxy address}

services:
  frontend:
    image: ${EMUHUB_IMAGE:?Set an authorized reviewed image}
    environment:
      <<: *emuhub-env
      SERVER_MODE: frontend
      FRONTEND_PORT: "80"
    volumes: *emuhub-volumes
    networks: [emuhub]
    restart: unless-stopped

  management:
    image: ${EMUHUB_IMAGE:?Set an authorized reviewed image}
    environment:
      <<: *emuhub-env
      SERVER_MODE: management
      MANAGEMENT_PORT: "3000"
    ports:
      - "127.0.0.1:3000:3000"
    volumes: *emuhub-volumes
    networks: [emuhub]
    restart: unless-stopped

  proxy:
    image: jc21/nginx-proxy-manager:2.16.0
    environment:
      INITIAL_ADMIN_EMAIL: ${NPM_ADMIN_EMAIL:?Set proxy admin email}
      INITIAL_ADMIN_PASSWORD: ${NPM_ADMIN_PASSWORD:?Set proxy admin password}
    ports:
      - "80:80"
      - "443:443"
      - "127.0.0.1:81:81"
    volumes:
      - ./proxy/data:/data
      - ./proxy/letsencrypt:/etc/letsencrypt
    networks:
      emuhub:
        ipv4_address: ${EMUHUB_PROXY_IP:?Choose the proxy address}
    restart: unless-stopped

networks:
  emuhub:
    ipam:
      config:
        - subnet: ${EMUHUB_PROXY_SUBNET:?Choose an unused private subnet}
```

Create a private `.env` alongside it. Replace the domain and email, and fill in a long, unique password. Fill in both network settings below. [How to choose a subnet and proxy address](Reverse-Proxy.md#choose-a-network).

```dotenv
EMUHUB_IMAGE=gr33k420/emuhub:beta
EMUHUB_DOMAIN=games.example.com
NPM_ADMIN_EMAIL=you@example.com
NPM_ADMIN_PASSWORD=
EMUHUB_PROXY_SUBNET=
EMUHUB_PROXY_IP=
```

Run `docker compose up -d` and set up Admin as in step 3. On the Docker host, open [Nginx Proxy Manager](http://localhost:81). [Set up DNS and HTTPS](https://github.com/gr33k/emuhub/wiki/Reverse-Proxy). Forward your domain to **http://frontend:80** with Websockets enabled. Only expose ports 80 and 443. Admin and the proxy dashboard stay on localhost.

</details>

<details>
<summary>Advanced: custom ports, local HTTPS and system picker</summary>

[Use the optional Compose generator](https://github.com/gr33k/emuhub/tree/main/docs/setup-generator). You do not need it to run the stacks above.

</details>

[First game walkthrough](https://github.com/gr33k/emuhub/wiki/First-Game) · [Backups and updates](https://github.com/gr33k/emuhub/wiki/Backup-and-Upgrades)
