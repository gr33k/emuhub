# Reverse proxy and HTTPS

You do **not** need a reverse proxy for an initial LAN-only EmuHub installation. Use the [LAN example](https://raw.githubusercontent.com/gr33k/emuhub/main/docs/public-wiki/examples/compose.lan.yml) first. For public access, give the frontend a trusted HTTPS address. In the supplied proxy stack, Management and proxy administration bind to the Docker host’s loopback interface, not its LAN address. Forward only the player through the proxy.

## Nginx Proxy Manager in the same stack

Choose the [all-system stack](https://raw.githubusercontent.com/gr33k/emuhub/main/docs/public-wiki/examples/compose.proxy-manager.all.yml), [two-system starter](https://raw.githubusercontent.com/gr33k/emuhub/main/docs/public-wiki/examples/compose.proxy-manager.yml) or [copy-paste example](Setup-Builder.md). If you already run a reverse proxy on ports 80 and 443, do not start a second one.

1. Save the downloaded template as `compose.yml`. Next to it create a private `.env` as below. Set your domain and email, and generate a unique long password. See the [release notes](Release-Status.md) to pin the image by digest. Use an unused private Docker subnet and a fixed address inside it, distinct from your LAN, VPN and other Docker networks. [Choose a network](#choose-a-network) before filling in the last two lines. Never commit this file. Docker administrators can see the initial proxy password.

   ```dotenv
   EMUHUB_IMAGE=gr33k420/emuhub:beta
   EMUHUB_DOMAIN=games.example.com
   NPM_ADMIN_EMAIL=owner@example.com
   NPM_ADMIN_PASSWORD=
   EMUHUB_PROXY_SUBNET=
   EMUHUB_PROXY_IP=
   ```

2. Review the [ROM paths](Installation.md), then run the commands below. Complete the [first admin setup](Installation.md#first-run) at `http://localhost:3000` before opening access. For a remote Docker host, run `ssh -L 3000:127.0.0.1:3000 -L 8181:127.0.0.1:81 user@docker-host` on your computer and use local ports 3000 and 8181.

   ```sh
   docker compose config --quiet
   docker compose pull
   docker compose up -d
   docker compose ps
   ```
3. Point the domain's DNS at your public address. Forward **only TCP 80 and 443** to the Docker host. Do not forward ports 81 or 3000.
4. On the Docker host, open `http://localhost:81` and sign in with the `.env` proxy account. In **Hosts > Proxy Hosts**, add the domain, scheme `http`, forward host `frontend`, forward port `80`, and enable Websockets. In **SSL**, request a Let's Encrypt certificate, accept the terms, and force SSL. The domain must reach your host for issuance.
5. Open `https://YOUR-DOMAIN` and test sign-in, a game launch, and a browser WebSocket feature. Management stays at `http://localhost:3000` on the Docker host. From another administrator computer, use an SSH tunnel or a separately protected management path rather than publishing that port.

The Compose stack pre-wires the right ports and trusted proxy peer; Nginx Proxy Manager still needs the one-time host/certificate setup in its UI. It cannot safely ship a universal public domain or certificate in a generic Compose file.

## Choose a network

Use an unused private subnet for the Docker stack. For example, pick two numbers from 1 to 254 for `X` and `Y`. Check that this network doesn’t overlap your LAN, VPN or another Docker network. Replace the letters with the **same two numbers** on both lines:

- `EMUHUB_PROXY_SUBNET=10.X.Y.0/24` is the network Docker creates.
- `EMUHUB_PROXY_IP=10.X.Y.11` is the fixed address of the proxy inside that network. It is not your server’s LAN address.

## Match the network to your proxy

The LAN template publishes host ports. A proxy on that host can use `127.0.0.1:8080` for the frontend. The bundled proxy instead uses `frontend:80` over the shared network and keeps both admin ports on loopback. Never proxy the management service to the public internet.

### Keep Admin private

Use Admin directly on your home network when possible. Bind its port to localhost if you only manage EmuHub from the Docker host. For remote management, connect to your home network first. Keep Admin off public interfaces and check the firewall on the Docker host. A gateway that rewrites source addresses can make public traffic look local.

If you already use a **private** Admin proxy, list its exact private address in `TRUSTED_PROXY_IPS` on the management service before upgrading. Have the proxy replace incoming client headers with its own `X-Real-IP` or `X-Forwarded-For`. Only private client addresses are accepted. Don't pass the separate `Forwarded` header. If you get a 403, check those settings from the local network rather than exposing another port.

Set `FRONTEND_PUBLIC_URL` to the frontend HTTPS URL. Set `MANAGEMENT_PUBLIC_URL` only when using a separate management URL. `TRUSTED_PROXY_IPS` must list the actual direct proxy socket peer seen by EmuHub. Never use a visitor address or trust every source to fix forwarded headers.

## Nginx example

The `map` belongs in Nginx's `http` context. Adapt the illustrated TLS server, or copy only its `location` into your existing TLS server. Replace the upstream if your proxy runs in Docker.

```nginx
map $http_upgrade $emuhub_connection {
  default upgrade;
  '' close;
}

server {
  listen 443 ssl;
  server_name emuhub.example.com;
  # Configure your certificate and key here.
  location / {
    proxy_pass http://127.0.0.1:8080;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection $emuhub_connection;
    proxy_buffering off;
    proxy_cache off;
  }
}
```

Preserve EmuHub's `Cross-Origin-Opener-Policy`, `Cross-Origin-Embedder-Policy`, and `Cross-Origin-Resource-Policy` response headers. Do not add duplicate, conflicting values at the proxy. WebSockets and progress streams must pass through. Apply upload limits suitable for your own BIOS/media workflow, while preserving the app's validation.

## Check the result

Open the wheel and one game through the final HTTPS URL. Check sign-in, an admin progress stream, and the browser's `crossOriginIsolated` value when using a threaded core. An HTTP 200 alone does not qualify gameplay or threaded execution.

Direct LAN HTTPS also exists through `LAN_HTTPS_ENABLED`, `LAN_HTTPS_HOSTS`, `FRONTEND_HTTPS_PORT`, and `MANAGEMENT_HTTPS_PORT`. Each client must trust the generated certificate through its normal operating-system process. Never bypass a certificate warning as an installation step.

## Optional Nginx Docker stack

Use the [complete Compose example](examples/compose.nginx.yml) and [Nginx configuration](examples/nginx.conf) in a new folder. This example exposes the frontend through Nginx and keeps management bound to host loopback.

1. Save the files as `compose.yml` and `nginx.conf`. Create `config`, `data`, `roms/nes` and `tls` beside them.
2. Put your trusted certificate chain at `tls/fullchain.pem` and private key at `tls/privkey.pem`. This example does not obtain or renew certificates; arrange renewal with your certificate tool and reload Nginx after renewal.
3. Replace all occurrences of `emuhub.example.com` in the Nginx redirect/server settings with your hostname (including every `server_name`).
4. Create `.env` with your reviewed image, frontend URL, an unused Docker subnet, and a fixed proxy IP inside that subnet. Choose addresses that do not overlap the host's existing LAN, VPN or Docker networks.

```dotenv
EMUHUB_IMAGE=YOUR_REVIEWED_IMAGE_TAG_OR_DIGEST
FRONTEND_PUBLIC_URL=https://emuhub.example.com
EMUHUB_PROXY_SUBNET=YOUR_UNUSED_DOCKER_SUBNET_CIDR
EMUHUB_PROXY_IP=YOUR_FIXED_PROXY_IP_INSIDE_THAT_SUBNET
```

These are placeholders, not working network values. The stack passes the exact fixed proxy IP as `TRUSTED_PROXY_IPS` to both services. It does not expose management through the public Nginx server. For an independently protected management proxy, add its exact peer and `MANAGEMENT_PUBLIC_URL` deliberately.

```sh
mkdir -p config data roms/nes tls
docker compose config --quiet
docker compose up -d
docker compose ps
```

Open the final HTTPS hostname and perform the checks above. Management remains at `http://localhost:3000` on the host. This stack's Compose structure is checked separately from a clean install; no new public image, certificate automation or game compatibility is implied.
