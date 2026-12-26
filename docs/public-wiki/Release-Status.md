# Beta 1 · Web Player and Admin

[Install with Docker](Installation.md) · [Download on Docker Hub](https://hub.docker.com/r/gr33k420/emuhub) · [Source and core references](https://github.com/gr33k/emuhub/releases/tag/v0.1.0-beta.1)

Use `gr33k420/emuhub:v0.1.0-beta.1` for Linux AMD64. To pin both services to the exact image we tested, put this in your `.env` instead:

```text
EMUHUB_IMAGE=gr33k420/emuhub@sha256:91bcd6a9da09aa4e945c2fb9071da263da192b560a5c1ef72bceb54143e087a6
```

## Coming next

The [PS5 client](PS5-Client.md) is in private testing ahead of its own beta. [Other native apps](Clients.md) are in development too. This Docker image includes the Web Player and Admin, not the native apps.

## What we tested

On December 26 we pulled the image from Docker Hub without signing in. We used an empty Docker engine on the same Linux server, with fresh settings and data folders. We started with the public LAN template, bound both ports to localhost and added read-only Game Boy and Genesis folders alongside NES and SNES.

| Test | Result |
| --- | --- |
| First setup | The runtime loaded and all four games were indexed. |
| Admin | Sign-in, Library Manager sorting, BIOS and Back navigation passed. The player did not serve the Admin list. |
| Game Boy and NES | Tetris showed the copyright screen. Super Mario Bros. reached World 1-1. |
| SNES and Genesis | Super Mario World and Sonic the Hedgehog both reached their title screens. |
| Restart | The library persisted. Each game had one recorded Web start. |

We checked the frames by eye after an early capture caught a black transition and a later contrast check flagged the blue sky in World 1-1. Chrome reported interrupted launch notifications, but we saw one saved start per game after each restart.

## What this does not cover

These were launch tests, not complete gameplay checks. This first-run check used local HTTP, not RetroAchievements over HTTPS. It did not test a second host, a full save migration or an upgrade and rollback.

The project license covers [original EmuHub code](Ownership-and-Legal.md), not every component in the image. The tested image includes all 74 bundled core files. No separate pack is needed for those files. Other runtime assets can download during setup.

Start with [installation](Installation.md), [Nginx Proxy Manager](Reverse-Proxy.md) or [backup and upgrades](Backup-and-Upgrades.md). Check the [system list](Systems.md) before importing a large library.
