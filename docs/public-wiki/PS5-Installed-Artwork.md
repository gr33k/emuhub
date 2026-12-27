# PS4 and PS5 game artwork

The PS5 client can look up missing artwork for games installed on the console. This feature requires a compatible PS5 client and server. The first server build with this feature is on the nightly channel.

1. In Admin, save your ScreenScraper account in Settings. IGDB can fill in missing covers and screenshots. If configured, SteamGridDB can supply official wheel logos.
2. Connect the PS5 client to your server over local HTTPS and sign in with a paired player.
3. Select an installed game. The client can request artwork for that title without sending your whole installed library. No console file server, scheduled task, or extra Docker port is needed.

The server checks the game name and platform. It rejects conflicting title IDs and skips ambiguous matches. ScreenScraper supplies standard wheel logos, 2D and 3D covers, screenshots and game clips when available. A missing video stays missing; the player can use the screenshot instead. Box art is not a screenshot.

Your provider accounts stay on the server. The server sends providers the search title and platform, not your player credentials. It caches downloads in a separate folder inside the configuration volume. It does not write to your console, edit your game library, or change system logos, themes, or videos.

If artwork is missing, check your provider settings and local connection. Some editions have no matching media. Existing artwork remains in place, and a missing image does not prevent a game from starting.
