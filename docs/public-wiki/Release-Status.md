# Beta 2 · Web Player and Admin

[Install with Docker](Installation.md) · [Download on Docker Hub](https://hub.docker.com/r/gr33k420/emuhub) · [Source and core references](https://github.com/gr33k/emuhub/releases/tag/v0.1.0-beta.2)

Use `gr33k420/emuhub:v0.1.0-beta.2` for Linux AMD64. To pin both services to the exact image we tested, put this in your `.env` instead:

```text
EMUHUB_IMAGE=gr33k420/emuhub@sha256:5cea5b0092bdfd14b5f0ae160ae5ee9367d3276d702ec28b4e714b95647f2476
```

## Wheel fixes

Switch 2 packages now respect hidden entries and appear only once. Switch 2 and Vita counts refresh when the catalog changes. You can browse both libraries in the Web Player. Playing them still requires a native client.

Standard, Steel and Carbon logos are kept separate. If a silver badge is still on your wheel, open **Admin → Media Scraper**, select **Wheel Logo** only, choose **Standard Wheel** and scan **Games Missing Selected Media**. The scan keeps your existing files. It can only fetch a standard logo if the provider has one.

Already running Beta 1? Finish any games or scans, then run `sh emuhub.sh update` in your Compose folder. [Backup and update instructions](Backup-and-Upgrades.md).

## Coming next

The [PS5 client](PS5-Client.md) is in private testing ahead of its own beta. [Other native apps](Clients.md) are in development too. This Docker image includes the Web Player and Admin, not the native apps.

## What we tested

We pulled the image from Docker Hub without signing in and tested it on Linux AMD64 with fresh settings, data folders and a separate Compose project. Both ports were bound to localhost. We added read-only Game Boy and Genesis folders alongside NES and SNES.

| Test | Result |
| --- | --- |
| First setup | The runtime loaded and all four games were indexed. |
| Admin | Sign-in, Library Manager sorting, BIOS and Back navigation passed. The player did not serve the Admin list. |
| Game Boy and NES | Tetris showed the copyright screen. Super Mario Bros. reached the World 1-1 intro. |
| SNES and Genesis | Super Mario World reached its title screen. Sonic the Hedgehog showed the SEGA logo. |
| Restart | The library persisted. Each game had one recorded Web start. |

In a separate test library, five Switch 2 games appeared without hidden or duplicate entries. Adding a second Vita game changed the count from one to two without restarting. All 74 bundled core files matched the Beta 1 checksums.

## Upgrading from Beta 1

We started a separate Linux Compose installation with the original Beta 1 download and four games. The original `sh emuhub.sh update` helper found the wheel fixes, verified the backup and switched both services to the new image. We extracted three files from the backup and compared them with the originals. All three matched.

All four games were still listed. Super Mario Bros. reached the World 1-1 intro after sign-in. A second check reported the current version without restarting either service. [How to update](Backup-and-Upgrades.md)

## What this does not cover

These were launch tests, not complete gameplay checks. We used local HTTP, not RetroAchievements over HTTPS. We did not test Docker Desktop, a full save migration or a full rollback.

The project license covers [original EmuHub code](Ownership-and-Legal.md), not every component in the image. The tested image includes all 74 bundled core files. No separate pack is needed for those files. Other runtime assets can download during setup.

Start with [installation](Installation.md), [Nginx Proxy Manager](Reverse-Proxy.md) or [backup and upgrades](Backup-and-Upgrades.md). Check the [system list](Systems.md) before importing a large library.
