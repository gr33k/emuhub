# PS5 client status

EmuHub has a **private experimental PS5 native client**. Installed development builds have displayed the EmuHub wheel and reached game-specific play, but this is not a public installer or a blanket compatibility claim. The PS5 client is not required to run the browser, Windows, or iOS clients.

The PS5 work includes LAN server discovery, a candidate household profile picker, native game providers, and PS5-specific media and controls. Each of these has its own test gate. In particular, a compiled pairing screen or a working server endpoint does **not** prove that a physical PS5 can securely pair, launch with that session, keep saves, and return cleanly from a game. Those end-to-end checks remain open.

PS5 game streaming is intended to remain **LAN-only** until separately qualified. Do not expose a PS5 media route to WAN to make pairing or launch appear to work. The normal [household pairing guide](Pair-a-Device.md) describes the server-side flow; PS5-specific setup should only be published after an installed-device test proves it.

Check the [client overview](Clients.md), [client/core matrix](Client-Core-Matrix.md), and [release status](Release-Status.md) before assuming a system or feature is available on PS5.
