# First game with Docker Compose

This walkthrough uses the **EmuHub v1 Beta LAN starter** on a trusted home network. You need Docker with Compose on a Linux AMD64 host, internet access for the first setup, and an NES or SNES game you’re authorized to use. No Docker Hub account or native app is required.

Already running EmuHub? Use [Backups and upgrades](Backup-and-Upgrades.md) instead. For a proxy or other systems see [Installation](Installation.md).

## 1. Make an empty folder

[Open Setup Builder](https://emuhub.tv/setup/). Leave NES and SNES selected. Keep **This computer** or select **NAS or another computer** and enter its private IP. Choose **Generate Compose**, then **Download**. Save **compose.yml** in the new folder. Keep the Builder tab open for step 4.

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

Docker downloads the image the first time. Keep Admin on your home network.

## 4. Create the administrator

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
