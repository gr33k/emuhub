# First game with Docker Compose

This walkthrough uses the **EmuHub v1 Beta LAN starter** on a trusted home network. You need Docker with Compose on a Linux AMD64 host, internet access for the first setup, and an NES or SNES game you’re authorized to use. No Docker Hub account or native app is required.

Already running EmuHub? Use [Backups and upgrades](Backup-and-Upgrades.md) instead. For a proxy or other systems see [Installation](Installation.md).

## 1. Make an empty folder

[Copy the home stack](Setup-Builder.md) or [download it](https://raw.githubusercontent.com/gr33k/emuhub/main/docs/public-wiki/examples/compose.lan.yml). Save it as **compose.yml**. The default ports are `3000` for Admin and `8080` for the Web Player. If a port is taken, change only the number before the colon.

## 2. Add a game

Use an existing game folder on your Docker host. For example, if your games are in `/mnt/games/nes` and `/mnt/games/snes`, your two ROM lines will look like this:

```yaml
  - /mnt/games/nes:/roms/nes:ro
  - /mnt/games/snes:/roms/snes:ro
```

Replace the path before the first colon with your **full folder path**. Delete the line for any system you don't use. Start with one uncompressed `.nes` or `.sfc` file.

Keep `./config` and `./data` beside `compose.yml`. Those folders hold your settings, saves and artwork.

## 3. Start EmuHub

Open a terminal **in that folder**. Run these commands in order. If a command fails, stop and fix that error before continuing.

```sh
docker compose config --quiet
docker compose pull
docker compose up -d
docker compose ps
```

Look for **frontend** and **management**. The first startup can take longer while runtime files download. If either keeps restarting, see [Troubleshooting](Troubleshooting.md).

## 4. Create the administrator

Open `http://localhost:3000` on the server, or replace `localhost` with the server’s LAN address from another computer. Don’t forward this port to the internet.

Wait for the setup form to appear. It creates the token. Read the one-time setup token privately from the same terminal:

```sh
docker compose exec -T management cat /config/secrets/account-bootstrap.token
```

Paste the token into **Admin**, then create the first administrator. This is not a Docker token. Don’t share it. Once setup is complete the file is removed. If the sign-in screen is already showing, use your existing account.

## 5. Scan and play

1. In **ROM Scanner**, choose NES or SNES. Check the path inside the container: `/roms/nes` or `/roms/snes`. Scan that system.
2. Find the title in **Library Manager**. Artwork can wait.
3. Open `http://localhost:8080` using the same host as before. Sign in, select the system and game, then press **Enter**.
4. Check the game responds. Open **Help → System controls** if the buttons aren’t what you expect. Use **Exit** to return to the wheel.

**No games?** Run `docker compose exec -T management ls /roms/nes` (or use `/roms/snes`). If the file is missing, fix the host folder on the left of the [volume mapping](Configuration-and-Paths.md) and run `docker compose up -d` again.

[Add artwork](Library-and-Media.md) · [Add another system](Systems.md) · [Test a save](Saves-and-Accounts.md) · [Set up HTTPS](Reverse-Proxy.md)
