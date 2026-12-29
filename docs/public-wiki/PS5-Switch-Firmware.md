# Switch firmware on PS5

EmuHub can install Switch firmware on an approved PS5 over your local network. This requires a server and a PS5 client that both support firmware downloads. It does not update the PS5 system software.

## First setup

1. In **Admin > BIOS > Nintendo Switch**, upload your firmware ZIP. Use the actual version as the filename, for example `22.5.0.zip` for version 22.5.0.
2. Pair the PS5 directly with your server over LAN HTTPS and sign in. If the console is already paired, keep that pairing.
3. In the same BIOS panel, select **Refresh consoles**. Under **PS5 firmware access**, check only the console you recognize.
4. Return to the PS5 client and sign in again. On a clean setup, the client checks the download before installing it. Existing firmware is left in place.

**Assets present** describes files on the server. It does not confirm the console is ready. Automatic setup covers firmware only. Personal Switch keys are not included and still require manual setup on the PS5.

## Which version will it use?

EmuHub prefers the highest valid version on the server. It keeps older named versions. A ZIP without a version uses a single slot: the next unversioned upload replaces it. The MD5 display is for comparison only. A matching checksum alone does not establish compatibility.

## If the console isn't listed

Check that you're connected directly to the right server over LAN HTTPS, not through a public proxy. Confirm the PS5 is paired, then refresh the list in Admin. If the firmware access panel is missing, check your server build. If the panel is present but no download starts, check that your client supports the feature and whether it already has firmware installed. Don't delete an existing installation to force a download.

Unchecking a console blocks further downloads. It does not remove files from that PS5.

[PS5 client](https://github.com/gr33k/emuhub/wiki/PS5-Client) · [PS5 releases](https://github.com/gr33k/emuhub-ps5/releases)
