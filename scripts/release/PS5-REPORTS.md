# PS5 bug reports

The relay is **off by default**. A compatible PS5 client can show the installed
server version from its normal authenticated profile request without using the
relay. If the version is missing or invalid, display "Unavailable".

## What gets shared

The client must show the exact report and ask separately before sending it.
Opening a preview, cancelling, or exporting locally or to USB must not contact
the relay. The server checks the confirmation flag; only the client can verify
that a player actually reviewed and confirmed the report.

The issue contains the client version and build, server version, reported or
player-corrected firmware, optional kstuff version, category, stage and code.
PS5Upload and ShadowMount status are omitted unless the player chooses to
include each one. No raw logs, saves, attachments, free text, game titles or
account, device or report IDs are sent to GitHub.

The issue is posted to **gr33k/emuhub-ps5** under the server operator's
GitHub identity. Treat it as public, even if the repository is private today.
Never include a credential in the client, Compose YAML, image or repository.

## Server operator opt-in

Only enable this on a trusted frontend. Leave the default in place if you
cannot restrict the credential to creating issues in the intended repository.

1. Mount the server-only credential read-only at
   `/run/secrets/emuhub_ps5_issues` in the frontend container. Use a regular
   file owned by the process user, mode `0400` or `0600`, not a symlink.
2. Set `EMUHUB_PS5_BUG_REPORTS=enabled` on that frontend and recreate it.
   To disable, remove the flag and mount, recreate the frontend and revoke
   the credential if it is no longer needed.

Only a signed-in, paired PS5 player on direct LAN HTTPS can submit. The relay
allows two attempts per device per hour and ten per server per day. Local
duplicate checks use hashes, submission times and issue numbers, not report
bodies. Records expire after 24 hours and are pruned on the next approved
submission. Preserve the frontend configuration volume across updates.

If submission times out, an issue may already exist. Do not retry automatically.
Check the issue tracker before choosing to send again.
