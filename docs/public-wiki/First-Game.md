# First game with Docker Compose

This walkthrough uses the **Beta 2 LAN starter** on a trusted home network. You need Docker with Compose on a Linux AMD64 host, internet access for the first setup, and an NES or SNES game you’re authorized to use. No Docker Hub account or native app is required.

Already running EmuHub? Use [Backups and upgrades](Backup-and-Upgrades.md) instead. For a proxy or other systems see [Installation](Installation.md).

## 1. Make an empty folder

[Download the starter](https://github.com/gr33k/emuhub/releases/download/v0.1.0-beta.2/compose.lan.yml) and save it as **compose.yml**. In the same folder make a plain-text file named **.env** with this single line:

```dotenv
EMUHUB_IMAGE=gr33k420/emuhub:v0.1.0-beta.3
```

On Windows, show file extensions so neither filename ends in `.txt`. Don’t use `:latest`.

## 2. Add a game

Create these folders next to the two files. Put one NES game in `roms/nes` or one SNES game in `roms/snes`. Start with an uncompressed `.nes` or `.sfc` file.

```text
emuhub/
  compose.yml
  .env
  config/
  data/
  roms/
    nes/
    snes/
```

The two containers read the games but write settings and media to `config` and `data`. Keep both folders when you update.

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

For a fresh install, read the one-time setup token privately from the same terminal:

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
