# Web Player

Open your EmuHub server on port `8080` or use the address your host gave you. Pick a system on the wheel and press **Enter** to browse its games. Press **/** to search by title.

## Choose a game

Pause on a title to watch its preview or see a screenshot. Press **Enter** to play. Open **Favorites** to find games you’ve starred. Select the EmuHub logo at the top left or choose **Back** to return to the system wheel.

**Web** games run in your browser. Dreamcast and PSP are in **Web beta**. GameCube is experimental. Games marked **Native** use a separate app for play. [See the full Web Player list](Client-Core-Matrix.md#web-player).

## Netplay

**Experimental beta · Web Player only.** Two players can play a supported game together on the same EmuHub server. Netplay is off by default. Both players need to sign in over HTTPS.

1. Select **Netplay** on the wheel, press **N**, or use **X** on an Xbox controller or **Square** on a PlayStation controller.
2. **Hosting?** An admin opens **Host Game**, picks a game and chooses **EmuHub players** or **Invite only**. For a private game, use **Copy invite link**.
3. **Joining?** Pick a room under **Games** or open the invite link. The host approves the request under **Players**.

The lobby lists games available for Netplay, not every game on the wheel.

**Server owners:** Open **Admin > Settings > Frontend > Netplay** and turn **Web Player** on or off. Save the settings. Turning it off hides the lobby on the next wheel refresh and stops new rooms and joins. Players already connected can finish their game.

The Web switch controls access to an existing Netplay setup. It does not install the game catalog or relay. The **Native clients** switch saves a preference for future EmuHub lobbies. It does not control RetroArch's own Netplay options.

## Controls and saves

Connect your controller before launching or use the keyboard. In **Help → System controls**, select your system, emulator and controller to see the button layout.

Sign in to use [synced saves](Saves-and-Accounts.md) and [RetroAchievements](Achievements-and-Cheats.md) with supported games. If you’re playing as a guest, your progress won’t sync to an account. Use **Exit** when you finish and let the save complete before closing the tab.

[Controls](Controls.md) · [In-game menu](Player-Menu.md) · [Pair a device](Pair-a-Device.md)
