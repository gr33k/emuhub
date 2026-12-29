# Back up or update EmuHub

EmuHub checks for updates but never installs one on its own. No Python required.

## Docker tags

| Image | When to use it |
| --- | --- |
| `gr33k420/emuhub:beta` | Recommended for everyday use. All Compose examples default to this tag. |
| `gr33k420/emuhub:latest` | The same image as beta. Docker uses this tag if you omit one. Use the explicit `:beta` tag for the update helper. |
| `gr33k420/emuhub:nightly` | A preview of upcoming changes. Use a separate installation and the nightly settings below. |

Keep Web Player and Admin on the same image. [See what changed on each channel](https://github.com/gr33k/emuhub/blob/main/CHANGELOG.md).

**Which update do I need?** An **EmuHub update available** notice on newer dashboards is for the Docker image. Choose **Review update** to use the Linux helper, or **How to update** for manual steps. If your dashboard predates the update button, use the terminal instructions below once. **Check core updates** (formerly **Check updates**) is for Web Player emulators. For apps installed on phones, computers, TVs or consoles, see [client repositories](Clients.md).

**Used the one-file LAN stack?** Before your first update, create `.env` next to `compose.yml` with this line. If you already have a `.env`, keep it.

```dotenv
EMUHUB_IMAGE=gr33k420/emuhub:beta
```

## Optional: try nightly

Stick with `:beta` for regular updates. Nightly lets you try upcoming changes without waiting for the next beta. It does not install automatically.

For a separate test stack, use `EMUHUB_IMAGE=gr33k420/emuhub:nightly` in `.env` and set `EMUHUB_UPDATE_CHANNEL: "nightly"` under the existing `environment:` section of each service in Compose. Both services must use the same image. Use separate data folders and ports. Start with `docker compose up -d`. Use the latest update helper below. Nightly keeps checking nightly even after the helper pins an image digest.

To switch an existing stack, back up first. Return to beta when the tested build reaches beta, or restore a compatible backup. Change the image back to `gr33k420/emuhub:beta`, remove the channel settings and run `docker compose pull` then `docker compose up -d`.

## Update from Admin on Linux

For the standard Compose setup, [download the latest helper](https://raw.githubusercontent.com/gr33k/emuhub/main/scripts/release/emuhub.sh) as `emuhub.sh` next to `compose.yml` and `.env`. Run this in that folder as the user who normally runs Compose:

```sh
sh emuhub.sh listen
```

Leave it running. Refresh **Admin → Dashboard**. When a newer version is available, choose **Review update → Back up and update**. Make sure nobody is playing or transferring files, then confirm the version. Cancel leaves everything alone.

The helper downloads the image, pauses Admin and Web Player, and verifies a full backup **before switching versions**. Allow room for the image and a copy of `config` and `data`. Watch the terminal for the backup path and final result. If the page stays on the old version, check that output before retrying. Keep the backup private.

Press **Ctrl+C** while idle to stop listening. The helper opens no network port and doesn't give either container the Docker socket. Keep Admin on your trusted network. Only enable this if you trust the administrators of this installation to start updates.

<details>
<summary>Optional: keep the helper running with a Linux user service</summary>

Save this as `~/.config/systemd/user/emuhub-updates.service`. Change `/srv/emuhub` to your installation folder.

```ini
[Unit]
Description=EmuHub update requests from Admin

[Service]
WorkingDirectory=/srv/emuhub
ExecStart=/bin/sh ./emuhub.sh listen
Restart=on-failure
RestartSec=30
TimeoutStopSec=10min

[Install]
WantedBy=default.target
```

Stop the foreground listener first. Run `systemctl --user daemon-reload` and `systemctl --user enable --now emuhub-updates.service`. This starts the listener with your user session, not an installation. Read progress with `journalctl --user -u emuhub-updates.service -f`. To turn it off while idle: `systemctl --user disable --now emuhub-updates.service`.

</details>

<details>
<summary><strong>Windows or Mac:</strong> Update with Docker Desktop</summary>

Use Docker Desktop’s Compose commands for now. The one-command backup helper has been tested on Linux Docker Engine, not yet on Docker Desktop.

1. Start Docker Desktop. Open **PowerShell** on Windows or **Terminal** on Mac in the folder containing `compose.yml` and `.env`. On Windows, use [Linux containers](https://docs.docker.com/desktop/features/wsl/).
2. Run `docker compose ps`. Check that you see your existing `frontend` and `management` services. If you don’t, stop and check the folder.
3. Finish games, transfers and scans. Run `docker compose stop frontend management`. For the standard starter, copy `config`, `data`, `compose.yml` and `.env` into a private, dated backup folder outside the installation. On Mac, press **Command + Shift + Period** in Finder to show hidden files. Check your copy before continuing.
4. If your `.env` already says `EMUHUB_IMAGE=gr33k420/emuhub:beta`, leave it alone. Otherwise, set that line to the [current image](Release-Status.md). Run `docker compose config --images` to check both services.
5. Run these two commands in order. If the first fails, don’t run the second.

```sh
docker compose pull frontend management
docker compose up -d --no-deps --no-build --pull never frontend management
```

Open Admin and Web Player and check a game and its saves. Your proxy and game folders don’t need an update.

If the download fails **before you run the last command**, restore the old `.env` and run `docker compose start frontend management`. If the new version already started, use the full rollback instructions under **Manual backups and updates** instead.

</details>

## Linux: one command

[Download the current helper](https://raw.githubusercontent.com/gr33k/emuhub/main/scripts/release/emuhub.sh) and save it as `emuhub.sh` next to `compose.yml` and `.env`. If you have the original helper, replace it before using `:beta`. Open a terminal in that folder.

Finish your games, transfers and scans. Run:

```sh
sh emuhub.sh update
```

If you’re current, nothing restarts. Otherwise you’ll see the available version and a confirmation prompt. Press **Enter** to cancel or type **y** to continue.

The helper downloads the official image first. Then it pauses just Web Player and Admin, makes a backup, checks the saved files and starts both services on the new version. It checks that both respond. Open a familiar game and check your saves.

The helper pins the verified image by digest when it updates. Leave that value in `.env`. The next update still works, and `previous-image.txt` identifies your exact rollback image.

### Back up without updating

```sh
sh emuhub.sh backup
```

The services pause while the backup runs. Allow room for a full copy of `config` and `data`. Large artwork collections take longer. Copy the dated folder under `backups/` to a secure second drive. **Keep it private:** it contains account data, settings and your `.env` file. Only use a backup marked `VERIFIED`.

Want to check for updates without making changes? Run `sh emuhub.sh check`.

<details>
<summary>What’s included? Will it work on my setup?</summary>

The helper uses a local Linux Docker engine, current Docker Compose v2 or newer, a standard shell and curl. It expects the EmuHub starter with local `config/` and `data/` folders, a single `compose.yml`, an unquoted `EMUHUB_IMAGE=` line in `.env` and both services running. It reads the [release list](https://github.com/gr33k/emuhub/blob/main/scripts/release/compose-releases.txt) from GitHub. It does not download or execute a new script.

The backup folder holds `backup.tar` (config and data), `compose.yml`, `.env`, `previous-image.txt` and a verification marker. Keep your own copies of games, external firmware and proxy data. The helper does not update your reverse proxy. Don’t run other tools that write to your library during maintenance.

For remote engines, custom mounts, extra Compose files or a setup the helper doesn’t recognize, follow the manual steps below.

</details>

## Recovery and custom setups

<details>
<summary>What if an update fails?</summary>

A failed image download leaves your running services alone. If the backup fails, the helper tries to restart the original containers. Never restore a partial archive. If the computer loses power, check `docker compose ps -a` and the backup folder before retrying. Remove the empty `.emuhub-maintenance` lock directory only after confirming the helper is no longer running.

If a new version fails after the switch, don’t point older software at upgraded data. Follow the recovery steps below. If you’re unsure, [ask for help](https://github.com/gr33k/emuhub/issues) without attaching private files.

</details>

<details>
<summary>Restore a verified helper backup</summary>

Restoring replaces progress since the backup. Keep the newer files aside until you’re sure.

1. Stop both services with `docker compose stop frontend management`. Move `config`, `data`, `.env` and `compose.yml` to a separate private folder. Don’t delete them.
2. In the original install folder, extract your own verified `backup.tar` to restore `config/` and `data/` with their original permissions. Copy the matching `.env` and `compose.yml` back from the same backup folder.
3. Set `EMUHUB_IMAGE` in that restored `.env` to the exact reference in `previous-image.txt`. Unset any shell override. Run `docker compose up -d --no-deps frontend management`.
4. Open both services, sign in, and check your library, games and saves.

</details>

<details>
<summary>Manual backups and updates for other setups</summary>

Keep the image revision, Compose file and persistent data together in your recovery plan. Back up `/config` and `/data`; retain your separate ROM and firmware backups according to your own storage policy. For Nginx Proxy Manager, back up the private `.env`, `proxy/data` and `proxy/letsencrypt` while the proxy is stopped. Protect certificate keys and credentials. Updating EmuHub does not require replacing the proxy.

To pin a specific build, use the published `gr33k420/emuhub` digest in the [release notes](Release-Status.md). Do not point a working installation at a private test or nightly build.

1. Record the running image tag/digest and current configuration.
2. Finish active games and stop scans, scraping and other writers.
3. Stop both EmuHub services for a consistent filesystem backup (`docker compose stop frontend management` for the starter file), or use a documented database-aware backup procedure.
4. Copy the persistent folders to a protected backup destination. Confirm the copy is readable.
5. Set `EMUHUB_IMAGE` in `.env` to the reviewed image reference from the release notes. Prefer the published digest (`repository@sha256:...`) so a mutable tag cannot change the rollback target.

For the starter Compose file, run these commands from the same install directory after setting the new image. If your shell exports `EMUHUB_IMAGE`, unset it first; exported settings override `.env`.

```sh
docker compose config --images
docker compose pull frontend management
docker compose up -d --no-build --pull never frontend management
docker compose ps frontend management
```

Check that the first command shows the intended EmuHub image. The pull and restart target only the two EmuHub services, not a bundled proxy. `ps` reporting `running` is not a readiness check: open Web and Admin, sign in, scan a small system, verify its wheel media, and test starting, playing, saving and exiting a game before resuming normal use.

To roll back, stop both EmuHub services and move the failed version's `/config` and `/data` folders aside. Restore the compatible snapshots to the original mount paths and set `EMUHUB_IMAGE` back to the prior digest. Start the two services again and repeat the same checks. Restoring old code over a migrated database is not automatically safe. Copying a snapshot over newer files without moving them aside can leave stale files behind. Never delete volumes or run a system-wide Docker prune as an upgrade step.

Changes made inside a running container disappear when Docker recreates it. Keep custom settings in the persistent folders and check your mount paths before upgrading.

Release maintainers can exercise the same install, upgrade, and rollback
flow on an independent host without touching an existing installation.
See [Verify the image on another host](Developer-Guide.md#verify-the-image-on-another-host).

</details>
