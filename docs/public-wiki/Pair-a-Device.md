# Pair a device on your home network

Pairing lets an approved native client show the player profiles you choose, without making everyone type a password each time. It is optional. Browser sign-in still uses a username and password, and pairing never gives access to the Management Console.

## Before you start

- Put the client and EmuHub server on the same home network. Use a supported native client with its household sign-in flow; availability differs by client and build. See [client status](Clients.md).
- Sign in to Management as an administrator. Under **Settings > Users > Household sign-in**, turn on the household profile picker and make the intended player profiles visible. An administrator profile may be offered for **play only**.
- Under **Settings > Network**, optionally turn on LAN discovery. Discovery only helps find the server; it is not permission to sign in. If the device cannot find EmuHub, use the direct LAN HTTPS address shown there.

## Pair once

1. Open the native client and choose the EmuHub server on your LAN, or enter its direct LAN address.
2. If asked to verify the server, scan the identity QR under **Settings > Network** or compare the certificate fingerprint shown on both screens. Do not enter a code until the identity matches. The QR identifies the server; it is **not** a login code.
3. In **Settings > Users > Household sign-in**, choose the profiles this device may show and select **Create pairing code**.
4. Enter that short code on the client within five minutes. The code works once. The client then shows only the approved profiles; choose one to play.

You do not need to copy the server ID, certificate hash, or device secret for a normal discovery-and-QR flow. Keep the pairing code private until the device accepts it. A client may offer a manual address and fingerprint route when it cannot scan QR codes.

## After pairing

Use **Switch user** or **Log out** in the client to change players. Use **Forget this device** on the client, or revoke it under **Settings > Users > Paired devices** if it is lost or shared with the wrong person. A revoked device must pair again. Hiding or disabling a profile also prevents it from being offered for household sign-in.

Pairing and password login are different. A LAN-paired session is play-only and cannot be refreshed or used for game access over WAN. For travel or other remote access, sign in with a password over a trusted HTTPS address; a LAN-only account needs a password before it can sign in remotely. The current anonymous browser-play setting is separate from this native-client flow.

## If something does not work

| Symptom | Check |
| --- | --- |
| No server appears | Make sure both devices are on the same LAN, LAN announcement is enabled and running, or enter the direct LAN HTTPS address manually. Discovery is optional. |
| Identity or certificate does not match | Stop. Check that you selected your server and that its certificate has not changed; do not bypass the warning. |
| No profiles or pairing button | Enable the household picker, make at least one active profile visible, and select it for this device. |
| Code rejected | Create a fresh code after checking the server identity. Codes expire after five minutes and cannot be reused. |
| Paired device cannot play | Check **Settings > Users > Paired devices**, the client's Allowed Clients setting, and whether that client's installed build supports paired game access. |

See [Accounts and saves](Saves-and-Accounts.md) for player data and [Management Console](Administration.md) for where these settings live. Pairing support is qualified per installed client; a server API or source build alone is not proof that a client works end to end.
