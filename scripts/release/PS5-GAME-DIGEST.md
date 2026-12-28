# PS5 download verification (staged)

The Web service returns the SHA-256 of a previously verified download. It does not accept a
file path, create a ROM, or hash a game on a player's request. No receipts ship with the image.

## Client

Use the paired server's direct, pinned LAN HTTPS origin. Send a PS5 player bearer and
`X-EmuHub-Client: ps5-native`. Do not forward credentials across redirects.

`POST /api/remote/ps5/game-digest` with `Content-Type: application/json`:

    {"version":1,"systemId":"nes","gameKey":"Orbit","extension":"nes","bytes":7}

IDs and keys are case sensitive. Extensions are lowercase without a dot. Accept only a
200 text/plain response (UTF-8) containing exactly 64 lowercase hex digits plus LF
(Content-Length 65). Compare to the local file hash. Never use a size match alone.
202 indicates metadata lookup pressure; retry after three seconds with a bounded budget.
404 is unknown or stale, including an older server. A missing checksum never authorizes
overwriting or removing local data. Reauthenticate on authorization failure.
Do not treat a digest as a download entitlement or a verification of game compatibility.

## Operator-only staging

Use only a trusted audit comparing actual delivered bytes to the device copy. Run the
offline issuer in the same filesystem namespace as the server, on a trusted filesystem
with reliable inode and nanosecond timestamps. A timestamp check cannot establish the
origin of an untrusted audit. Do not accept evidence or timestamps submitted by a player.

    node server/ps5-game-receipts.cjs /private/new-directory < /private/verified-audit.json

Input is an object with `beforeNs` (decimal string, Unix nanoseconds before the audit)
and `evidence` (array). Each entry contains `request` as above, `delivered` (absolute
server-side path of the selected object), `serverHash`, `clientHash` and `member`.
For a DS archive use the archive path, exact member index and hashes of the extracted
member, not of the archive. For managed CCI use the output path, source hash in
serverHash and the delivered CCI hash in clientHash. For all other cases use the
matching hashes of the delivered file. Use null for member except for DS archives.

The offline verifier checks the selected source, existing preparation records, sizes,
audit cutoff and stable device/inode/size/mtime/ctime. It can inspect CHD headers and
DS archive listings. It never invokes preparation. Duplicate requests fail the batch.
Discard incomplete staging directories. Keep audits and receipts private and out of Git.
The server reads from `CONFIG_DIR/managed/ps5-game-digests` only. Deployment of receipts
is a separate operator decision; retain the previous set for rollback. The server
process must be able to read, but players must not be able to write, the receipts.
Reissue after a catalog rewrite, scanner update, device remount or file replacement.
Never refresh a stale receipt by copying its hash to a new identity.

## Regression checks

Run `node --test server/ps5-game-digest.test.cjs`. Before enabling the endpoint, verify
fresh and returning paired HTTPS, unauthorized and hidden-game denials, exact 65-byte
responses, missing receipts, a same-size replacement and a PS5 readback without any
automatic removal. Verify the release includes the new server module, not only the route.
