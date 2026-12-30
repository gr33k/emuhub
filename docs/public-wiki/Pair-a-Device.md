# Sign in on another device

For **EmuHub v1 Beta**, use the Web Player. You don’t need a pairing code.

1. On the server, use **Admin → Settings → Accounts** to check that the player has an account.
2. On the second device, open the server’s player address in a browser. For the LAN starter that’s `http://YOUR-SERVER-LAN-IP:8080`, not `localhost` and not the Admin port.
3. Sign in with the player’s own account. For features that require a secure connection, use your [HTTPS address](Reverse-Proxy.md).
4. Before switching devices for a long game, [test a save](Saves-and-Accounts.md) with the same title and core.

## What about a native app?

The [PS5 Beta](PS5-Client.md) and [Windows Pre-alpha](Windows-Desktop.md) are separate apps in private testing. Use the server’s player address, not its Admin address. Follow the connection instructions for your app version. Never use the first-run administrator token to sign in on a device.

## PS5 household players

On builds with **Admin → Settings → Accounts → PS5 LAN pairing**, password pairing links just the account you sign in with. Use that on a shared or guest network. For a household PS5 on a trusted LAN:

1. Use direct LAN HTTPS with a configured trusted LAN subnet. In **Frontend & API Access**, enable **PS5 (LAN only)**, turn off **Require PS5 sign-in**, then save. This alone does not enable password-free access.
2. In **PS5 LAN pairing**, enable **Household player picker**. Expand **Household players** and review which accounts are visible. Only active accounts with no pending password change qualify. Visibility applies to all household clients.
3. Enable **Password-free PS5 pairing** only if you trust every device on the LAN. Check the list of 1 to 16 players before confirming. Any client on that network identifying as a PS5 can register and play as those players, including access to their saves. Paired sessions have no Admin access.
4. Connect a **new, unpaired** PS5 profile to the verified server. Choose an avatar. A remembered device keeps its original player list. Refreshing the picker or setting auto login does not add players. Preserve any unsynced progress before changing profiles.

Turn password-free pairing off after registration to stop new automatic pairings. This does not revoke existing devices. Web sign-in is unchanged.

[Client availability](Clients.md) · [Web Player](Frontend.md) · [Troubleshooting](Troubleshooting.md)
