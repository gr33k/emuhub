# EmuHub v1 Beta · Web Player and Admin

[Install with Docker](Installation.md) · [Download on Docker Hub](https://hub.docker.com/r/gr33k420/emuhub) · [Release files](https://github.com/gr33k/emuhub/releases/tag/v0.1.0-beta.2)

Use `gr33k420/emuhub:beta` for Linux AMD64. The name stays the same across beta updates. To pin this particular build instead, use the following line in `.env`:

```text
EMUHUB_IMAGE=gr33k420/emuhub@sha256:fb57f8fb9471f7a8288393c84402f6819794dccb68cd3effe4adeb7c448a8ffb
```

## Desktop installer links

**Admin → Clients → Check releases** looks up each of the seven client projects on GitHub. The check skips private feeds without spending your GitHub API quota. You can see preview versions without replacing a stable installer. There’s no macOS installer published. On a Mac, open the Web Player in your browser. The Compose templates still work. If you installed an earlier build, [download the current Linux helper](Backup-and-Upgrades.md) before switching to the `:beta` tag.

We pulled `gr33k420/emuhub:beta` without signing in, checked the image digest, verified all 74 core files and tested the client catalog. The Linux helper recognized the current build without restarting either service. We repeated the four game launches and restart test on this build. The full upgrade test used the preceding wheel update.

## Wheel fixes

Switch 2 packages now respect hidden entries and appear only once. Switch 2 and Vita counts refresh when the catalog changes. You can browse both libraries in the Web Player. Playing them still requires a native client.

Standard, Steel and Carbon logos are kept separate. If a silver badge is still on your wheel, open **Admin → Media Scraper**, select **Wheel Logo** only, choose **Standard Wheel** and scan **Games Missing Selected Media**. The scan keeps your existing files. It can only fetch a standard logo if the provider has one.

Already using EmuHub? Finish any games or scans, then run `sh emuhub.sh update` in your Compose folder. [Backup and update instructions](Backup-and-Upgrades.md).

## Coming next

**Windows Server support is coming soon.** For now, the tested setup is Docker on Linux AMD64.

Coming soon: the [PS5 client](PS5-Client.md) for jailbroken consoles. We’re testing it privately on firmware **4.03**. [Other native apps](Clients.md) are in development too. This Docker image includes the Web Player and Admin, not the native apps.

## What we tested

The first start takes longer while the runtime gets ready. In our fresh install the first request for the player loader took about 23 seconds. On the preceding build, the same file loaded in under 4 ms once ready. This measures the loader file, not how fast a game starts.

We pulled the image from Docker Hub without signing in and tested it on Linux AMD64 with fresh settings, data folders and a separate Compose project. Both ports were bound to localhost. We added read-only Game Boy and Genesis folders alongside NES and SNES.

| Test | Result |
| --- | --- |
| First setup | The runtime loaded and all four games were indexed. |
| Admin | Sign-in, Library Manager sorting, BIOS and Back navigation passed. The player did not serve the Admin list. |
| Game Boy and NES | Tetris showed the copyright screen. Super Mario Bros. reached the World 1-1 intro. |
| SNES and Genesis | Super Mario World reached its title screen. Sonic the Hedgehog showed the SEGA logo. |
| Restart | The library persisted. Each game had one recorded Web start. |

In a separate test library, five Switch 2 games appeared without hidden or duplicate entries. Adding a second Vita game changed the count from one to two without restarting. All 74 bundled core files matched the original checksums.

## Upgrade test

We started a separate Linux Compose installation with the first public download and four games. The original `sh emuhub.sh update` helper found the wheel fixes, verified the backup and switched both services to the new image. We extracted three files from the backup and compared them with the originals. All three matched.

All four games were still listed. Super Mario Bros. reached the World 1-1 intro after sign-in. A second check reported the current version without restarting either service. [How to update](Backup-and-Upgrades.md)

## What this does not cover

These were launch tests, not complete gameplay checks. We used local HTTP, not RetroAchievements over HTTPS. We did not test Docker Desktop, a full save migration or a full rollback.

The project license covers [original EmuHub code](Ownership-and-Legal.md), not every component in the image. The tested image includes all 74 bundled core files. No separate pack is needed for those files. Other runtime assets can download during setup.

Start with [installation](Installation.md), [Nginx Proxy Manager](Reverse-Proxy.md) or [backup and upgrades](Backup-and-Upgrades.md). Check the [system list](Systems.md) before importing a large library.
