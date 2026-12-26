# Browser tests

## Beta 2: public Docker Hub install

With fresh settings, four games started and the library survived a restart. See [what we checked](Release-Status.md) for the exact screens reached.

## December 26, 2026: public Beta 1

The [public Docker Hub install](Release-Status.md) started with empty settings. Super Mario Bros. reached World 1-1, Tetris showed its copyright screen, and Super Mario World and Sonic the Hedgehog reached title screens. All four entries survived a restart. This check did not exercise every game, save transfer or achievement.

## Earlier builds, for reference only

The following records describe older builds. They are **not** the current [playback policy](Systems.md). In particular, 3DS, Wii and PS2 require a native client in Beta 2. Treat deployment references below as historical.

### December 21, 2026: private Docker Hub installation

Times below are the player's reported time to game start, not time to finish the initial installation. The first runtime download took about 36 seconds on the test server.

| Game | System | Start | Screen observed |
| --- | --- | ---: | --- |
| Tetris | Game Boy | 3.3 s | Copyright screen |
| Super Mario Bros. | NES | 4.5 s | World 1-1 lives screen |
| Super Mario World | SNES | 3.6 s | Save selection |
| Sonic the Hedgehog | Genesis | 4.0 s | SEGA intro |

We used a signed-in browser and checked that each game had exactly one recorded start after a restart. These timings are examples, not a guarantee for your server or network.

### October 7, 2026: earlier browser checks

These October 7, 2026 results are carried forward from the live qualification work. The documentation update did not rerun the games. Results apply to the named game, route and actions; they do not qualify every title, client or feature.

| System / core | Browser evidence | Remaining limits |
| --- | --- | --- |
| 3DS / Azahar | After the format overlay restart, Harvest Moon status/content and its Mac Chrome title passed; earlier New Game/character selection with X confirmation remains recorded | Sustained play and broader controls/features remain open |
| 3DS / Azahar · Sega 3D Classics | 256 MiB `.3ds` returned ready/CCI; public Mac Chrome showed Sega/M2 startup, save-data initialization, Professor Asobin and animated Power Drift PRESS BUTTON | Second cartridge/title-frame pass only; X/Enter/Z and a lower-screen click did not prove selection. Menu/gameplay, actual touch, audio, save restore and sustained play remain pending; larger ROMs are not qualified |
| 3DS / isolated single-content CIA | Brunswick reached title and touch prompt | Not a general CIA-format or sustained-play pass; the inspected Mario & Luigi CIA is unsupported GBA Virtual Console content, with detection/UI correction not deployed |
| Wolfenstein 3D / ECWolf | Public Mac Chrome `/play/wolf3d/wolfenstein-3d`: Enter selected New Game, Episode 1 and difficulty to reach Floor 1; Arrow Up visibly moved forward; Control animated a shot and reduced ammo 8 → 7 | Title-specific start/move/fire pass only. Mouse capture displayed On but pointer lock remained null after automated click; physical pointer, gamepad, saves and sustained play remain pending |
| Doom / PrBoom | Earlier active-gameplay and Enter/Up scene response retained. Latest public Chrome DOOM v1.9 rendered title/demo; focused raw Enter/Escape did not open menu, but retropad Enter opened New Game after restart | Raw menu/movement/fire and retropad regression checks pending; source device-selection candidate is not deployed. No new movement/fire pass; physical gamepad, pointer, saves, Exit and sustained play remain unqualified |
| Quake / TyrQuake | Public Mac Chrome `/play/quake/quake`, dedicated player with `keyboardMode=raw`: Escape opened native menu, Enter chose Single Player/New Game, repeated W moved toward the center doorway and Control produced shotgun muzzle flash | Title-specific keyboard start/move/fire pass; earlier menu/new-level evidence retained. Physical mouse capture/release, gamepad, shaders, saves, netplay, alternate builds, Exit and sustained play remain pending; no source/service change |
| ZX Spectrum / exact core build not recorded | Útok bílé myšky twice reached game-data download 100%, outer loader 80%, then NETWORK ERROR | Live launch fails; the filename-header fix is source-tested and built but not deployed |
| Amstrad CPC / exact core build not recorded | Klax rendered original GX4000/CPC visuals and Press Fire to Start | Space/X/Z did not prove player-controlled start; animated tiles and score movement are not input evidence |
| Commodore PET / exact core build not recorded | Bomber rendered its German introduction and difficulty prompt | Digit 1 left the prompt visible through focused-canvas and native browser input; difficulty selection and gameplay controls remain unqualified |
| Commodore 128 / exact core build not recorded | Beyond Zork reached its original 80-column Insert Side 2 / Return prompt; Disks listed both disks with Disk 2 selected | Return via native browser and focused iframe canvas did not visibly advance; story gameplay/native input remain pending. Pointer-lock WrongDocumentError after canvas click is not proven causal |
| Commodore 64 / core build not recorded | 1942 reached its game-owned title/trainer in Mac Chrome | Gameplay movement/fire not proven; do not transfer this result to every C64 core |
| Commodore 64 / VICE x64sc · 1943 | Public Mac Chrome `/play/c64/1943` auto-booted past BASIC/FOL intro to 1943 ONE YEAR AFTER / USE JOYSTICK in retropad mode | Brief Z/X at port 2 and X at port 1 did not prove start. Port 2 was restored and verified; movement/fire/gameplay pending. This is separate from the earlier 1942 title/trainer result |
| ZX81 / Astral Convoy · raw keyboard; exact core build not recorded | Public Mac Chrome: at PRESS ANY KEY TO START, focused A twice reproduced a transition to moving black-and-white game frames; the run quickly returned to intro | Title-specific keyboard start only. Brief Right did not prove steering; movement/fire, gamepad and sustained play remain unqualified. Earlier inconclusive attempts and the separate 3D-3D historical/automated results remain distinct |
| Sharp X1 / exact core build not recorded | 1942 showed its title and scrolling shooter scene in public Mac Chrome | HUD said DEMO; X and Left/Right attempts did not prove a player-controlled start or steering |
| VIC-20 / VICE xVIC | September 8/9 held X/Z fire started Attack of the Mutant Camels and reached game content in Gamepad mode; earlier start-level response retained. October 7 reached PRESS FIRE FOR START | Latest short raw/retropad taps are inconclusive, not a demonstrated regression; no held-input replay or physical-gamepad test completed. Right Control then Z/B did not confirm a port switch; live backend options have no generic joyport selector. Full controls/sustained play pending; no global port override |
| MSX / latest blueMSX replay; exact build not recorded | 10-Yard Fight rendered its real field; earlier Enter one-player start retained. In Gamepad/retropad mode X opened the virtual keyboard; Shift closed it | X did not perform advertised B/fire. Scoped MSX/MSX2 bridge candidate is not deployed; directional/action controls, physical gamepad, saves and sustained play remain unqualified |
| MSX2 / raw keyboard; exact core build not recorded | Earlier `msx2/1942-japan` redirected to `/play/msx2/1942`. Follow-up `1942 (Japan)` raw replay: focused Space at PUSH SPACE KEY reached LAST 30 STAGES / READY PLAYER 1, then scrolling carrier/air-combat frames and score | Brief automated Right taps did not prove steering before game over/return to menu; later Space was inconclusive. Start/frames only; held physical movement, fire, gamepad, saves, sustained play and alternate blueMSX/retropad pending. Brief taps do not establish a keyboard regression |
| Commodore Plus/4 / VICE xPlus4 | Public Mac Chrome `plus4/007` auto-booted from BASIC to the game-owned 007 title/splash; iframe used `keyboardMode=retropad`, joystick port 1 and fast-load | Short Z/X/Space canvas presses did not visibly advance. Auto-boot/title only; physical gamepad, movement, fire and sustained play remain pending |
| NEC PC-8801 / Quasi88 | Public Mac Chrome `/play/pc88/a-e` showed original A.E title/credits, animated space/city sequence and score/stage/attack display; panel advertised native Keyboard, Enter Start and Space Action | Focused Enter/Space did not establish player-controlled start, movement or progression; possible attract/demo. Title/game-owned visuals only; input, saves and sustained play unqualified |
| Philips P2000T / M2000 · current Doolhof | Public Mac Chrome `/play/p2000/doolhof` loaded `Doolhof.zip`, maze/title and `Toelichting ? <J/N>` | Short focused N/Shift+N did not establish continuation; maze animation is not player-control evidence |
| Philips P2000T / historical 3D Doolhof 2 | `/play/p2000/3d-doolhof-2-19xx-nl` now returns Game not found; the corresponding ROM is absent from the current mounted library | Missing historical title is separate from the current Doolhof input check. Do not transfer the older successful test to this different ROM |
| Amiga / PUAE | Public Mac Chrome `/play/amiga/a-10-tank-killer`, Disc 1 of three selected, passed AmigaDOS/Dynamix and a lengthy progressing intro/credits to MAIN MENU / FLY ONE MISSION; outer loader cleared | Automated first-row click and focused Enter did not prove selection. Cursor appeared at left edge after one click; physical replay needed before declaring a mouse bug. Mouse/keyboard/gamepad, flight, disk switching, saves and sustained play pending |
| ScummVM / Monkey Island | A scene displayed in Mac Chrome | Requested floppy-DOS route resolved to an Amiga variant; correct variant and pointer move/click/drag remain unqualified |
| ScummVM / Beavis and Butt-head Do U (Windows) | Live Mac Chrome reached a cafeteria gameplay frame after the built-in unsupported-game warning; 4,598-entry staging took 8m54s | A game-area click moved the cursor to the top instead of selecting the location; sustained play, correct pointer controls and gamepad remain unqualified |

### What to include in a new report

For a launch issue, tell us whether you saw the system BIOS, the game's own title screen or actual gameplay. For input problems, include your controller model, browser, input mode and the action that failed. For saves, report whether a clean exit and reopen restored progress. See [Troubleshooting](Troubleshooting.md).

[Archived technical test notes from the original guide](https://github.com/gr33k/emuhub/blob/6b86ba6d7869439d4ed03bacd8cdb643da53ce1e/docs/public-wiki/Web-Qualification.md)
