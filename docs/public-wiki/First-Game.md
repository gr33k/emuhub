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

Open a terminal **in that folder** and run:

```sh
docker compose up -d
```

Docker downloads the image the first time. Open `http://localhost:3000` on the server. From another computer, replace `localhost` with the server’s LAN address. Keep Admin on your home network.

## 4. Create the administrator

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

## 5. Scan and play

1. In **ROM Scanner**, choose NES or SNES. Check the path inside the container: `/roms/nes` or `/roms/snes`. Scan that system.
2. Find the title in **Library Manager**. Artwork can wait.
3. Open `http://localhost:8080` using the same host as before. Sign in, select the system and game, then press **Enter**.
4. Check the game responds. Open **Help → System controls** if the buttons aren’t what you expect. Use **Exit** to return to the wheel.

<details>
<summary>No games after scanning?</summary>

Run `docker compose exec -T management ls /roms/nes` (or use `/roms/snes`). If the file is missing, fix the host folder on the left of the [volume mapping](Configuration-and-Paths.md) and run `docker compose up -d` again.

</details>

[Add artwork](Library-and-Media.md) · [Add another system](Systems.md) · [Test a save](Saves-and-Accounts.md) · [Set up HTTPS](Reverse-Proxy.md)
