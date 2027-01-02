# EmuHub changelog

Choose the section for the Docker tag you use. **Beta** is the default and `latest` follows it. **Nightly** gets changes first. A higher build number on one channel doesn't mean the other channel has received that update.

[How to update](docs/public-wiki/Backup-and-Upgrades.md) | [Beta image history](scripts/release/compose-releases.txt) | [Nightly image history](scripts/release/nightly-releases.txt)

## Beta

| Build | What changed |
| --- | --- |
| 42 | Choose between conflicting saves and keep the other copy in History. Sync compatible CD-i saves across devices, manage LAN pairing and SteamGridDB credentials, and fetch better PS4 and PS5 wheel artwork. The PS5 client is a separate package. |
| 21 | The Web core updater installs only the updates you select and protects custom files. SuperGrafx games can load RetroAchievements again. |
| 11 | Local HTTPS keeps its identity across restarts. Servers can handle paired PS5 sessions. Web games no longer need a PlayStation 2 folder to start. |
| 10 | Admin shows available server updates. With the optional Linux helper, you can back up and update from the dashboard. |
| 9 | The updated loading screen now appears whichever way you open the Web Player. |
| 8 | Setup defaults to the current computer. The first scan shows progress and refreshes the library when it finishes. |
| 7 | Open Admin from the installer to create the first account with a private, time-limited link. |
| 6 | Web games use only the cheat codes you turn on. Older NES control mappings work again. |
| 5 | Checking native client releases uses fewer GitHub requests. |
| 4 | Admin checks all seven native client platforms and distinguishes previews from stable installers. |
| 3 | The desktop client list distinguishes app downloads from server releases. |
| 2 | The Web Player shows scanned Switch 2 and Vita games with updated counts and artwork choices. |
| 1 | First public beta. Run the Web Player and Admin in Docker, scan your library, download artwork and sync saves. |

## Nightly

**PS5 client Beta 1 (private testing):** Server nightly .42 adds artwork improvements for the native client. The console PKG is a separate release, not part of the Docker image. [PKG availability](https://emuhub.tv/clients/#ps5) · [Requirements and setup](https://github.com/gr33k/emuhub/wiki/PS5-Client)

| Build | What changed |
| --- | --- |
| 44 | The Admin dashboard shows native system availability instead of a dash. Native-only previews keep their Beta label. Web core status still reflects the server's installed cores. |
| 43 | In the Web Player, SAME CD-i uses the left stick for the pointer. Choose the right stick or Off in Game controls. The D-pad still works. Admin lists verified beta client downloads separately from stable installers. |
| 42 | Manage the SteamGridDB key in Settings > Credentials. PS4 and PS5 artwork checks resize oversized logos, skip review cards and try other sources for missing images. |
| 41 | PS5 clients can fetch artwork for installed PS4 and PS5 games without the 45-second wait between titles. Missing wheel logos and screenshots retry separately, with PlayStation Store and Steam as fallback sources for matched games. |
| 40 | Admin → Settings → Accounts now lets you review household players and enable password-free PS5 pairing on a trusted LAN. Existing devices keep their approved players. |
| 39 | Continue supported SAME CD-i MPEG games between the signed-in Web Player and Windows. Web waits for saves on exit and skips clock-only changes. Paired PS5 support requires a compatible client and is still in testing. |
| 38 | Compatible Windows clients can now sync SAME CD-i saves through EmuHub. Resume on another Windows installation or recover an earlier save from History. |
| 37 | SAME CD-i plays recognized MPEG editions in the Web Player with an optional Digital Video Cartridge ROM from Admin > BIOS. Compatible native clients can request the combined BIOS automatically. The original ZIP stays unchanged. |
| 36 | Paired PS5 clients can browse PS3 folders, original Xbox ISOs, Wii U WUA files and prepared Vita ZIPs. PS2 and PS3 disc logos use the serial and title. Missing PS4 and PS5 logos can refresh without replacing other artwork. |
| 35 | Signed-in clients can show the server version. Paired PS5 clients can submit reviewed bug reports to GitHub through an [optional server relay](scripts/release/PS5-REPORTS.md). Reporting is off by default. |
| 34 | Native clients can check for updates on their installed channel, beta or stable. Admin still offers stable installers only. Nothing downloads or installs automatically. |
| 33 | PS5 Storage can verify unchanged ROMs again after a drive remount. Loading messages now use the same pixel font in Admin and the Web Player. |
| 32 | PS5 Storage can verify more games automatically, including prepared discs and extracted DS games. Manage Web Netplay in Admin under Settings > Frontend. The native preference is reserved for future EmuHub lobbies. |
| 31 | Compare conflicting saves before starting a game in the Web Player or from Profile. The other copy stays in History. Admin now checks private network access and links to each native client's GitHub project and releases. |
| 29 | Restored and Synced follow the Web Player controls. Achievement popups take up less room inside handheld bezels. |
| 28 | Compatible Web and native cores share in-game battery saves for the same player and game. Emulator save states stay separate. |
| 27 | Admin lists native clients in a compact table with platform icons and release links. |
| 26 | Paired PS5 clients can check a local game against the server's record of the download. |
| 25 | System controls show photos of more consoles and handhelds. |
| 24 | A late upload based on an older save goes to History instead of replacing your current progress. |
| 23 | Controls & Help shows system icons in the picker and a picture of the selected console. |
| 22 | Player profiles have a new layout and shorter save histories. Choose Detailed, Compact or Off for achievement popups. |
| 20 | Select individual Web core updates without replacing custom files. Restored RetroAchievements support for SuperGrafx. |
| 19 | The Retro Paradise background is back behind the Admin logo. |
| 18 | Admin links to the PS5 firmware guide from the Switch BIOS page. |
| 17 | Admin can approve a paired PS5 to download firmware you supply. |
| 16 | Paired PS5 clients can check which supported BIOS files are present on the server. |
| 15 | Paired consoles can request artwork for installed PS4 and PS5 games. |
| 14 | A new Switch library can open before its first scan. Nightly update checks refresh after an upgrade. |
| 13 | Added media delivery for native clients and optional library preparation. |
| 12 | Admin checks for updates on the channel you chose. |
| 11 | Nightly started with the same image as beta build 11. |

## Stable

No stable release yet. Use `gr33k420/emuhub:beta` for the regular release channel.
