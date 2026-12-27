# Admin

Use port **3000** with the LAN starter. Start with [one game](First-Game.md). Keep Admin private even if you give the Web Player a public address. In the proxy template this port is bound to the server’s loopback address.

## From folder to wheel

| Where | What to do |
| --- | --- |
| Dashboard | Check library totals, installed components and outstanding jobs. A detected game isn’t automatically playable. |
| ROM Scanner | Select a system and check the [container path](Configuration-and-Paths.md). Start with a small folder. |
| Clients | Choose **Check releases** to see native app versions. The [client directory](https://emuhub.tv/clients/) also lists public downloads. |
| ROM Scanner → Game readiness | Check the file or preparation result for systems with extra steps. A prepared game can still need a native client. |
| Library Manager | Search by title, sort, check visibility and review media. If a game appears here but not on the wheel, check whether it’s hidden. |
| BIOS | Compare the required names for the [system and core](Systems.md) before adding your files. |
| Configs | Check the core and its settings. Make one change, save, and launch again to check the result. |
| Media Scraper | [Fetch missing artwork](Library-and-Media.md) after the game scans correctly. Check the results before replacing existing files. |
| Themes | Adjust the wheel’s presentation. Check the preview and then open the Web Player. |
| Cheats | Choose codes for the exact game version. [Achievement rules](Achievements-and-Cheats.md) can restrict their use. |

## Where settings live

- **Settings → Accounts:** manage players and access policy.
- **Settings → Credentials:** enter your ScreenScraper credentials or configure IGDB. A connection test checks what you entered. Save the changes before leaving.
- **Settings → Achievements:** configure RetroAchievements. Players connect their own [profiles](Achievements-and-Cheats.md).
- **Settings → Frontend → Cloud Saves:** check **Allow Cloud Saves**. This does not turn on RetroAchievements.
- **Settings → Emulators:** check installed cores. Enable extra cores if needed for a particular system.

## Who’s playing?

**Access** separates visits from confirmed game starts. Use the client filter on **Top systems** and **Top games** to compare Web Player, all reporting native clients or one native platform. Connecting or downloading alone isn't a game start. An older client that doesn’t report starts can be missing from these rankings.

For a failed job, start with **Logs**. If you [report a problem](Troubleshooting.md), remove account details, addresses, tokens and private folder names first.
