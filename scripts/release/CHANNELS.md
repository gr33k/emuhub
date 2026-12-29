# Publish once, promote by digest

## Check the running stack

Run `sh scripts/release/check-runtime-mounts.sh WEB_CONTAINER ADMIN_CONTAINER` before and after a rollout. Omit both names from a standard Compose project directory. This read-only check fails if the two running containers use different images or a mount hides the server, public assets or dependencies. It does not compare writable layers or prove a game works.

If a mount is flagged, identify its original purpose and which clients still use it. Compare with a clean deployment of the same digest, then test both first use and returning players. Verify launch, input, exit and relaunch on affected devices. Keep a rollback until those checks pass. Never carry an old server entrypoint into a new release just to preserve a customization.

## Web core changes

Before publishing a core or updater change, test the exact candidate against a fresh data directory and a disposable copy of an existing installation. Never run a trial refresh on a live library.

```sh
node --test server/core-update-policy.test.js server/core-maintenance-assets.test.js \
  server/emulatorjs-gpgx-cue-guard.test.js server/retroachievements-supergrafx-canary.test.js
npx --no-install vitest run src/pages/admin/AdminDashboard.test.tsx
```

1. Record checksums of the runtime, core archives, aliases, reports and system configs. Offer one extra-core update. Confirm only that package changes, a second check does nothing, and a stale selection cannot start a shared runtime download.
2. Test a modified companion and a failed validation. Unrecognized files must survive; a failed replacement must restore the previous package. Keep a separate verified backup for gameplay failures that file checks cannot detect.
3. Verify all bundled archive checksums against the release inventory. A missing required family or a failed download is a failure, not an optional variant. Check PSP and DOSBox Pure with the installed threaded builds.
4. Launch the affected games through the normal Web Player. Include a signed-in SuperGrafx cartridge, an extra core, and a disc title whenever the runtime changes. Verify input, exit, relaunch and saved settings. Record achievement-set loading separately from a new unlock. Repeat from the pulled image before promoting to beta.

For a beta-only repair, branch from the revision label of the installed beta image. Apply just the reviewed fix and repeat the checks. Promoting the current nightly digest instead would include every intervening change.

## Keep a changelog

In the pull request that registers each image, add a row to [CHANGELOG.md](../../CHANGELOG.md) for that channel. Use the build number from the image label, newest first. Describe what changes for players or hosts, including any action they need to take. Keep private test notes and local details out of the changelog.

For a promotion, compare the two images **on the destination channel**. Summarize the important changes since its previous release, not just the last nightly. For a backport, list only the fixes it contains. A tag alias such as `latest` does not get another entry. When stable launches, give it its own version list and apply the same check.

Run `node --test scripts/release/channel.test.cjs` before merging the registration. This checks the beta and nightly build lists against the changelog. Use the reviewed channel entry as the starting point for release announcements.

## Release steps

Beta is the default. `latest` tracks `beta`, never `nightly`. Keep Compose on the explicit `:beta` tag. Nightly is opt-in. Publishing is manual, not a timer or a side effect of merging a pull request. Use one publisher at a time. Never push a running container or a private working tree.

1. Merge the reviewed source to main. Build the Linux amd64 image once from that revision. Use a unique, increasing build ID (such as `v0.1.0-beta.12`) in both EMUHUB_RELEASE and the OCI version label, plus the full commit in the OCI revision label. This ID does not publish a beta. Verify the source inputs, cores, backup/update and fresh install. Push only a unique `gr33k420/emuhub:nightly-<commit>` tag. Pull it back and test it.
2. From an up-to-date checkout, get the candidate manifest digest from that push and the previous digest from the last line of nightly-releases.txt. Run the preview below. Check the candidate revision against the merged source and the test record. Repeat with `--publish` only when ready. Submit the printed row to nightly-releases.txt via PR. Verify the Admin check.
3. After testing nightly, use the same registered build ID and digest with the **beta** command and the last digest from compose-releases.txt. Preview first. Explicit publication copies the existing manifest to its numbered tag, then `beta`, then `latest`, without building. All three must read back at the candidate digest. Submit the printed row to compose-releases.txt via PR. Never add unpromoted builds to that file.

```sh
node scripts/release/channel.cjs nightly "$BUILD_ID" "$DIGEST" "$PREVIOUS_NIGHTLY"
node scripts/release/channel.cjs beta "$BUILD_ID" "$DIGEST" "$PREVIOUS_BETA"
```

The preview pulls the image and checks its metadata and exact manifest bytes with Docker Buildx. A moving tag and a Git commit are not atomic. If interrupted, compare the remote tag digest with both recorded digests before retrying. If the numbered tag and `beta` match the candidate but `latest` still matches the previous beta, rerun the same command to finish `latest` only. If all tags already moved, verify the pull and finish the missing list PR. Stop on any unrelated digest. Never overwrite a numbered tag. On failure, pin the previous digest and restore the matching backup if needed. There is no stable channel yet.
