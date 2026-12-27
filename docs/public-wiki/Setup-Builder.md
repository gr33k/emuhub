# Run EmuHub at home

**One file, two services.** Docker pulls `gr33k420/emuhub:beta` from Docker Hub. All you need is Docker with Compose and a game. No domain, reverse proxy or Docker Hub account required. Tested on Linux AMD64.

## 1. Copy this into `compose.yml`

Use a new folder on your Docker host. [Download the starter file](https://raw.githubusercontent.com/gr33k/emuhub/main/docs/public-wiki/examples/compose.lan.yml) or copy it below. Already have a library? [Download the stack with all 78 systems](https://raw.githubusercontent.com/gr33k/emuhub/main/docs/public-wiki/examples/compose.lan.all.yml) instead and remove the ROM lines you don't use.

```yaml
# Home network. Change the game folders on the left. Remove systems you do not use.
x-emuhub-volumes: &emuhub-volumes
  - ./config:/config
  - ./data:/data
  - ./roms/nes:/roms/nes:ro
  - ./roms/snes:/roms/snes:ro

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
      LAN_HTTPS_ENABLED: "false"
    ports:
      - "3000:3000"
    volumes: *emuhub-volumes
    restart: unless-stopped
```

## 2. Set your game paths and ports

Change only the **left side** of each game line. For example, if your SNES games live in `/games/Super Nintendo`, replace the SNES line with:

```yaml
  - "/games/Super Nintendo:/roms/snes:ro"
```

Keep `/roms/snes:ro` on the right. Both services read the same folder. Leave `./config` and `./data` in place for settings, saves and artwork.

The default ports are **3000** for Admin and **8080** for the player. To use another port, change just the first number: `"8090:80"` puts the player on `8090`.

## 3. Start and play

In the folder containing `compose.yml`, run:

```sh
docker compose pull
docker compose up -d
```

Open **Admin** at [localhost:3000](http://localhost:3000). Wait for the first-account form, then get your private setup token:

```sh
docker compose exec -T management cat /config/secrets/account-bootstrap.token
```

Paste it into Admin, create your account and run **ROM Scanner**. Open **Web Player** at [localhost:8080](http://localhost:8080) and pick a game.

On another device, replace `localhost` with your server's LAN address. Keep both ports on your home network. Some games need [HTTPS](https://github.com/gr33k/emuhub/wiki/Installation#lan-first-no-reverse-proxy).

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
  - ./roms/nes:/roms/nes:ro
  - ./roms/snes:/roms/snes:ro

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

Create a private `.env` alongside it. Replace the domain and email, and fill in a long, unique password. The subnet must be unused on your network.

```dotenv
EMUHUB_IMAGE=gr33k420/emuhub:beta
EMUHUB_DOMAIN=games.example.com
NPM_ADMIN_EMAIL=you@example.com
NPM_ADMIN_PASSWORD=
EMUHUB_PROXY_SUBNET=10.203.241.0/24
EMUHUB_PROXY_IP=10.203.241.11
```

Run `docker compose up -d` and set up Admin as in step 3. On the Docker host, open [Nginx Proxy Manager](http://localhost:81). [Set up DNS and HTTPS](https://github.com/gr33k/emuhub/wiki/Reverse-Proxy). Forward your domain to **http://frontend:80** with Websockets enabled. Only expose ports 80 and 443. Admin and the proxy dashboard stay on localhost.

</details>

<details>
<summary>Advanced: custom ports, local HTTPS and system picker</summary>

[Use the optional Compose generator](https://github.com/gr33k/emuhub/tree/main/docs/setup-generator). You do not need it to run the stacks above.

</details>

[First game walkthrough](https://github.com/gr33k/emuhub/wiki/First-Game) · [Backups and updates](https://github.com/gr33k/emuhub/wiki/Backup-and-Upgrades)
