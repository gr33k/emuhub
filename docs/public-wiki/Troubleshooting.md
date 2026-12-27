# Troubleshooting

| Symptom | First checks |
| --- | --- |
| Setup link expired or missing | Run `sh emuhub.sh start` beside your Compose file for another link. Or use the [first administrator steps](First-Game.md). On an existing installation, sign in instead. Never delete the config folder to restart setup. |
| Empty wheel | Check the game in Library Manager, including visibility. Confirm both containers see the same read-only mount. |
| The player says a native client is required | Check the [system list](Systems.md). Reinstalling the browser core does not enable a native-only system. |
| Proxy says 502 | Confirm the intended frontend is running and listening on its actual upstream port before changing proxy rules. |
| Scanned game will not launch | Match frontend/admin mounts, container path, format, required BIOS and selected core. |
| BIOS screen, emulator menu or black picture | Confirm the game data was mounted and the exact core supports it. This is not a gameplay pass. |
| Threaded core will not start | Check trusted HTTPS and cross-origin isolation through the final proxy URL. |
| Controller works on wheel only | Focus the player; check input mode, core mapping and native provider settings. |
| No artwork | Distinguish missing provider media from login, quota and service errors. Preserve existing valid files. |
| Wheel is slow | Note whether delay happens during navigation, media load or game launch; check active scans and media jobs. |
| Game is slow | Check the exact device/core and resolution. Lowering presentation resolution does not fix every CPU bottleneck. |
| Save is missing | Confirm account, game identity, core save format and successful clean-exit upload. Keep local files. |

For a [bug report](https://github.com/gr33k/emuhub/issues), include client/build, system/core, title, exact steps, visible result, audio/input behavior and a short redacted screenshot or log excerpt. Do not attach ROMs, BIOS, credentials, private addresses or account databases.

If you change a core, test that system before changing a shared runtime. A launch should reach game-owned content, accept input, sustain play and return cleanly.
