# Backups and upgrades

Keep the image revision, Compose file and persistent data together in your recovery plan. Back up `/config` and `/data`; retain your separate ROM and firmware backups according to your own storage policy. For Nginx Proxy Manager, back up the private `.env`, `proxy/data` and `proxy/letsencrypt` while the proxy is stopped. Protect certificate keys and credentials. Updating EmuHub does not require replacing the proxy.

For stable releases use the published `gr33k420/emuhub` digest in the [release notes](Release-Status.md). Do not point a working installation at a private test or nightly build.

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

The live deployment can contain temporary container overlays. Those disappear on recreation; make sure the intended fixes are in the reviewed image before replacing a container.

Release maintainers can exercise the same install, upgrade, and rollback
flow on an independent host without touching an existing installation.
See [Verify the image on another host](Developer-Guide.md#verify-the-image-on-another-host).
