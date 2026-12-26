# Developer guide

This repository contains the Web Player, Admin, server and installation guides. Start with the [source build notes](https://github.com/gr33k/emuhub/blob/main/BUILD.md). Native apps are developed separately.

## Source map

| Area | Source |
| --- | --- |
| Frontend | `src/`, React + Vite |
| System defaults and formats | `src/config/systems.ts` |
| Player control profiles | `src/lib/playerControlProfiles.ts`, `src/lib/helpControlGuide.ts` |
| Server and launch adapters | `server/` |
| Achievement qualification | `server/retroachievements-support-matrix.js` |
| Save targets and storage | `server/save-sync.js` |
| Native client status | [Devices and related projects](Clients.md) |
| Public documentation source | `docs/public-wiki/` |

Use a clean checkout for changes and keep machine-specific data out of commits.

## Checks

Use the project's Node 24 toolchain for server work. On a capable development host:

```sh
npm ci
npm --prefix server ci
npm run build
npm test
npm run test:server
```

Choose focused tests while editing, then complete the checks appropriate to the change. `npm run build` includes the sublane and player-contract audits. Build success does not replace a rendered or physical gameplay test. Production-data instances are not test fixtures.

For a Web beta release, start from a clean export. After checking redistribution permissions, source obligations and notices for each exact build, run `node server/web-achievement-pack.js stage /absolute/path/to/approved/cores` in that export before building the Docker image. Do not point this at an installed server. The input must contain the approved flat archive filenames from `server/web-achievement-pins.json`, except the N64 files already in source. Only matching archives are staged. A hash match checks identity, not permission. Do not commit staged binaries. Development builds without the pack still run, but cannot pass the beta image verification.


Docker builds additionally require three BuildKit secrets for the application identity: `screenscraper_dev_id`, `screenscraper_dev_pass` and `screenscraper_softname`. People installing the public image do not need developer credentials. Supply them only through BuildKit secret files, never source, command arguments, logs or documentation. The compiled helper is the intended server-only developer identity for a distributable image; review the exact output image and its history, and do not mistake obfuscation for protection against extraction. End-user ScreenScraper logins remain separate runtime settings and must never be bundled.

For a release build or credential change, pass `--no-cache-filter rcheevos-hash-build` to `docker buildx build`. [BuildKit does not use secret values as cache keys](https://docs.docker.com/build/cache/invalidation/#build-secrets). Do not publish an image built with a dummy helper, and do not treat a successful frontend build as a runnable server image. Verify the final image's first boot on empty volumes and its actual Web, Admin and sign-in behavior before publishing.

## Add a system or core

Use [Catalog maintenance](Catalog-Maintenance.md). Keep stable system/core IDs, ordinary defaults, earning companions, native routing and save formats distinct. A source registry addition starts as registered or beta, with untested capabilities.

## Public release

Use `gr33k420/emuhub` only for reviewed public releases. Publish matching source, notices and build instructions alongside each release. Check that someone without a maintainer login can access them.

### Verify the image on another host

Label the reviewed build with `org.emuhub.release=web-admin-beta` and
`org.opencontainers.image.revision=<full reviewed commit SHA>`. Do not use
those labels for operator images or QA fixtures. A tag or labels alone
are not verification.

On an independent Docker host with the reviewed Git source available, pull
the exact published repository digest from the release notes. Verify that
digest and its expected source before treating it as an installable beta:

```sh
docker pull "$EMUHUB_RELEASE_DIGEST"
bash scripts/release/verify-published-web-image.sh "$PROBE_ROOT" \
  "$EMUHUB_RELEASE_DIGEST" "$EMUHUB_RELEASE_COMMIT"
```

Use Node 24 and an existing private writable directory for `PROBE_ROOT`.
To test a rollback, pull the previous reviewed release's digest too, and
pass its reference and commit as the last two arguments. Use only throwaway
probe folders, not the production installation.

The verifier refuses a mutable tag, a foreign repository digest, an
unreviewed image label, and packaged player/server files that differ from
the reviewed source. It checks the developer helper inside a networkless
container without displaying its output. A successful probe still does not
approve the credential's distribution, replace an image/history audit, or
prove rendered gameplay, cloud saves, or a browser performance target.

### Publish a Compose update

[User instructions](Backup-and-Upgrades.md) · [Updater source](https://github.com/gr33k/emuhub/blob/main/scripts/release/emuhub.sh)

The public Docker tag is `gr33k420/emuhub:beta`. Keep each versioned build and digest for recovery. Before updating the tag, verify the new build and append its digest to the updater list. Confirm the public tag and the list agree before updating the install guide.

The last line in [compose-releases.txt](https://github.com/gr33k/emuhub/blob/main/scripts/release/compose-releases.txt) is the proposed update for all listed versions. Append a unique `vX.Y.Z` or `vX.Y.Z-beta.N` and its immutable `sha256:…` digest only after testing the public image, upgrades from supported releases and recovery. Keep earlier supported lines intact. Never add private, nightly or untested builds. If a migration requires an intermediate step, don't advertise a direct update.

Run `sh scripts/release/test-emuhub.sh` for offline checks. Rehearse backup, restore, upgrade and a second no-op update on a disposable Linux stack. Test a failed backup before publishing. Compare the downloadable script with the reviewed source and check that the published release list returns the intended target.

### Before publishing

Check the exact release files and all Git history for private data. Verify the provenance and terms of each included core, dependency and asset. Keep private builds and credentials out of the publication repository.

Protect the default branch against deletion and force pushes. Verify that only the designated maintainer can merge changes through pull requests. Do not publish directly from a development checkout.
