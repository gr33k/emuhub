# Browser tests

## December 21, 2026: private Docker Hub installation

The [release status](Release-Status.md) summarizes the four-game test. Times below are the player's reported time to game start, not time to finish the initial installation. The first runtime download took about 36 seconds on the test server.

| Game | System | Start | Screen observed |
| --- | --- | ---: | --- |
| Tetris | Game Boy | 3.3 s | Copyright screen |
| Super Mario Bros. | NES | 4.5 s | World 1-1 lives screen |
| Super Mario World | SNES | 3.6 s | Save selection |
| Sonic the Hedgehog | Genesis | 4.0 s | SEGA intro |

We used a signed-in browser and checked that each game had exactly one recorded start after a restart. These timings are examples, not a guarantee for your server or network.

## October 7, 2026: earlier browser checks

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

## Deployed handling is not gameplay qualification

The isolated 3DS format overlay is now live in both services. Standalone `.cxi` / `.app` NCCH and `.3dsx` handling passed 9/9 targeted NAS tests, the NAS Vite build and syntax checks in both service images. Harvest Moon's public status/content and Mac Chrome title passed after restart.

**CXI/APP/3DSX game-owned browser frames remain unqualified.** DspDump `.3dsx` reports structurally ready only; a recognized utility is not proof of playable homebrew. Compressed `.z3dsx` / `.zcci` / `.zcxi`, multi-content or install-only CIA and split archives remain unsupported or unqualified by the current EmuHub route. The inspected Mario & Luigi CIA is GBA Virtual Console content rejected by Azahar, explaining the earlier conversion black frame. Its bounded detector and unsupported-message/UI source candidate passed 10/10 tests but is not deployed; live status still offers Prepare. No automatic GBA-ROM extraction or gameplay pass is claimed. See [3DS formats](Nintendo-3DS.md).

The separate ELF/AXF source candidate now scans and validates 32-bit little-endian ARM headers, routes originals read-only and preserves the extension. Focused tests passed **11/11 locally and on NAS**, but **the candidate is not deployed**. No actual ELF/AXF sample or Chrome game-owned frame/gameplay was tested; controls, saves and sustained play remain unqualified. This does not enable or qualify compressed/archive formats.

## ScummVM staging and mouse capture

The frontend-only player overlay now stages at most four archive files concurrently and reports actual completed-file progress from 82% to 94%. A Chrome replay showed the count and percentage advancing. The observed staging interval was **8 minutes 54 seconds** (October 7, 03:31:16–03:40:10 PDT), about nine minutes. **The live overlay is not a proven speed improvement.** This single timing does not qualify overall launch performance or sustained play.

In the live Beavis and Butt-head Do U check, changing **Mouse capture On → Off** unexpectedly restarted the player and repeated the archive load. A source fix passed the NAS build, but **that UI fix is not deployed** pending a coordinated release. No-restart switching remains unverified live. The later gameplay-frame check also found incorrect pointer targeting: a click in the game area displaced the in-game cursor to the top instead of selecting that location. Correct pointer move/click/drag and gamepad operation are not qualified.

A separate backend performance candidate passed **2/2 isolated archive-stream tests on both Mac and NAS**, including byte-identical ZIP response output while retaining DOS Content-Length behavior. The candidate is built but **not deployed**, pending approval for a shared-server change. These tests do not qualify live latency, controls or other-user load. Neither that candidate nor the pending mouse-capture UI fix is part of the live staging overlay.

## Spectrum launch failure and pending header fix

The repeated Spectrum failure occurs when the ROM alias response puts the accented filename `Útok bílé myšky (1993).tzx` directly into `Content-Disposition`; the server rejects the header. The source fix uses an ASCII-safe `filename` fallback plus a UTF-8 extended `filename*` across ROM-alias branches.

The combined filename-header and ScummVM/DOS stream tests passed **4/4 on Mac and NAS**. A candidate image built from the undeployed archive candidate passed syntax checking, but **is not deployed**, pending shared-server approval. Source tests do not close the live Spectrum launch failure or qualify any gameplay/input. The earlier isolated archive result remains 2/2; the combined suite adds header coverage.

## Wolfenstein control-guide correction is not deployed

The live ECWolf panel showed generic WASD/Space guidance, while the replay verified Arrow Up movement and Control firing. A source-only correction scoped to `wolf3d` now labels Arrows Move, Control Fire, Enter Choose and Esc Game menu. The focused NAS tests passed **20/20**. Actual bindings and other computer diagrams were unchanged. **The corrected UI is not deployed**; its rendered text still needs verification in a coordinated frontend release. The observed keyboard gameplay pass does not depend on that pending text correction. See [controls](Controls.md).

## Doom input-device candidate is not deployed

At `/play/doom/doom-v1-9`, the latest raw Keyboard replay could not open the native menu with focused Enter/Escape. Changing to Gamepad/retropad through the normal restart flow allowed focused Enter to open New Game. Raw mode was restored and its iframe setting verified before the tab closed. The difference concerns these input modes; it does not mean the ROM failed to render or every keyboard path failed. Earlier limited gameplay evidence remains historical, not proof that the current raw-mode gap is resolved.

A Doom-only source candidate selects RetroKeyboard/Mouse (device 3) for raw mode and RetroPad (device 1) for retropad, during initial configuration and after startup. **The NAS source-contract tests passed 2/2, but the candidate is not deployed or browser-qualified.** It leaves the separate Quake II device handling unchanged. Live Chrome raw menu/movement/fire and retropad regression checks must pass before promoting this candidate; shader, save and normal-exit checks also remain open. An isolated Doom canary subsequently rendered title/demo, but short Escape/Up/Enter taps did not establish controlled input. No retropad, shader, save, normal-exit or sustained-play gate was completed; the candidate remains unqualified and undeployed.

## MSX input candidates failed to establish a fix

The public MSX1 10-Yard Fight replay reached real game content, but Gamepad-mode X opened blueMSX’s virtual keyboard. Initial source analysis found overlapping synthetic-key and generic RetroPad mappings. **Disabling only the generic bridge still opened the keyboard in an isolated canary**, despite the earlier 4/4 source-contract tests. Those tests did not establish the intended runtime behavior.

A revised canary selected the effective RetroPad device in retropad mode, mapped buttons directly and disabled the synthetic-key remapper in that mode. A short X tap no longer opened the keyboard, but **popup suppression is not a start, steering or firing pass**. Neither MSX1 nor MSX2 controlled start/movement/action was established. Short raw-mode MSX2 Space taps were also inconclusive; the earlier separate public raw-mode start/frame evidence remains valid history and is not downgraded by this canary.

**Neither candidate is fixed, release-qualified or deployed.** Both generations still need meaningful held/trusted input, directional/action and intentional virtual-keyboard-toggle checks, raw-mode regression checks and physical-gamepad replay. Canary-only player edits are not a deployed or qualified production image.

## Shared checks still open

No physical gamepad was attached for these browser checks. Actual controller buttons, axes, hotplug and multiplayer need their own tests. A keyboard response is not gamepad proof.

Photoreal machine-specific virtual keyboards, their layout and dispatched keys, the remaining computer systems, mouse capture/escape, save/exit behavior and the full core matrix are still pending. Historical canaries and existing feature maps do not replace this current qualification work.

To promote a result, record the exact client/core/build and title variant, game-owned picture, meaningful input, audio, duration, saves, clean Exit and any feature-specific evidence. Keep beta and unqualified labels until their checks pass.

[System catalog](Systems.md) · [Controls](Controls.md) · [DOS and ScummVM](DOS-and-ScummVM.md)
