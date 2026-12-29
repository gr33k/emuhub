# RetroAchievements and cheats

**[Check the 44 Web systems and their cores](Web-Achievements.md)** before troubleshooting an individual game.

## Connect your account

1. Open EmuHub over HTTPS and sign in to your player profile.
2. In **Profile**, find **RetroAchievements**. Under **Secure account connection**, enter your RetroAchievements username and password and connect the account.
3. Launch a supported game from the Web Player. If your profile says achievement play is disabled, ask the administrator to enable it.

## Achievement popups (nightly)

Choose **Profile → Achievements → Achievement popups** before launching a game. **Server default** follows the setting in **Admin → Settings → Achievements**.

- **Detailed** (the initial default) shows the badge, title, points and challenge description when available.
- **Compact** leaves out the description.
- **Off** hides the popups. You can still earn achievements.

The Web Player shows a pixel trophy if the badge isn't available. Native clients need support for the same setting.

## Setting up the server

In **Admin → Settings → Achievements**, check service setup and enable achievement play. The beta includes the reviewed Web core files. Check the runtime and installed components under **Settings → Emulators**. If you use **Arduboy** or **Dreamcast**, open **Admin > Settings**, turn on **Enable Extra Cores**, then search for and download **Ardens** or **Flycast** respectively. Wait for **Downloaded** before checking achievement readiness. You can leave systems you don't use disabled.

## What the messages mean

- **Achievement set loaded** means the game was recognized. Complete an achievement's requirements to earn it. Starting the game alone does not earn an award.
- **Progress pending** means the connection was interrupted. Leave the game open while it retries. Check your RetroAchievements profile to confirm an award was recorded.
- **Casual** is not Hardcore mode. Check the active mode before playing.

## Why a game might not show achievements

A ready system means the server found the required emulator files. The game edition, region and selected emulator also matter. If one title has no achievement set, check the exact version on [RetroAchievements](https://retroachievements.org/) and try the system's default emulator. A working game can still lack achievements.

The Web Player and native clients have separate support. PlayStation 2, GameCube and Wii are not included in the Web achievement count.

## Cheats

Use the player's cheat menu when available. Choose codes for your exact game version and check the result in the game. A code listed in the catalog may not work with your emulator, and the active achievement mode may restrict cheats.

When reporting an issue, include the system, game edition, selected emulator and message you saw. Never post passwords, API keys, launch links containing credentials or save files. See [Feature support](Feature-Support.md).
