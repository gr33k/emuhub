# Sign in on another device

For **EmuHub v1 Beta**, use the Web Player. You don’t need a pairing code.

1. On the server, use **Admin → Settings → Accounts** to check that the player has an account.
2. On the second device, open the server’s player address in a browser. For the LAN starter that’s `http://YOUR-SERVER-LAN-IP:8080`, not `localhost` and not the Admin port.
3. Sign in with the player’s own account. For features that require a secure connection, use your [HTTPS address](Reverse-Proxy.md).
4. Before switching devices for a long game, [test a save](Saves-and-Accounts.md) with the same title and core.

## What about a native app?

Native apps are separate development projects. The public Web Player and Admin release does not include a native installer or a household pairing wizard. If you're testing a private app, follow the instructions for that specific build. Don’t use the first-run administrator token for device sign-in.

[Client availability](Clients.md) · [Web Player](Frontend.md) · [Troubleshooting](Troubleshooting.md)
