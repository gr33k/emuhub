# Release status

**No public build is available yet.** [gr33k420/emuhub](https://hub.docker.com/r/gr33k420/emuhub) is the public image location. Use the exact version or digest announced for your release. The private test repository is not required for a public installation. There is no published nightly.

## What passed

The December 26 private beta test used Linux AMD64. We pushed the image to Docker Hub, pulled it by digest and started Web Player and Admin with empty settings and data folders. Docker could reuse cached layers on the same host.

| Test | Result |
| --- | --- |
| First setup | The runtime loaded and all four games were indexed. |
| Admin | Sign-in, Library Manager sorting, BIOS and Back navigation passed. The player did not serve the Admin list. |
| Game Boy and NES | Tetris showed the copyright screen. Super Mario Bros. reached the World 1-1 lives screen. |
| SNES and Genesis | Super Mario World showed the animated title demo. Sonic the Hedgehog reached Green Hill Zone in the demo. |
| Restart | The library persisted. Each game had one recorded Web start. |

## What this does not cover

These were launch tests, not complete gameplay checks. The local HTTP test could not exercise RetroAchievements over HTTPS. The browser denied a keep-awake request in the isolated core test and reported interrupted requests despite the recorded starts. We still need a clean-host check and a save, upgrade and rollback test on the release image.

The project license covers [original EmuHub code](Ownership-and-Legal.md), not every component in the image. The tested image includes all 74 bundled core files. No separate pack is needed for those files. Other runtime assets can download during setup.

Start with [installation](Installation.md), [Nginx Proxy Manager](Reverse-Proxy.md) or [backup and upgrades](Backup-and-Upgrades.md). Check the [system list](Systems.md) before importing a large library.
