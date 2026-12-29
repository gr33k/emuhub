# EmuHub on Windows

[Windows on GitHub](https://github.com/gr33k/emuhub-windows) · [All clients](Clients.md)

## Play in a browser

Open the Web Player address you chose during setup. If you used the defaults and Docker is running on this PC, open [localhost:8080](http://localhost:8080). If your server runs on another computer or NAS, use its address instead of `localhost`.

Sign in, choose a system and pick a game. [Check browser compatibility](Client-Core-Matrix.md) or [find your controls](Controls.md).

## Windows desktop app

**Private pre-alpha.** The desktop app targets Windows 10 and 11. There’s no public installer yet. When it opens, look for the setup wizard in [Windows Releases](https://github.com/gr33k/emuhub-windows/releases).

The installer covers [76 systems](Client-Core-Matrix.md#native-clients). Switch and Switch 2 are separate private previews. [PS4 and PS5 emulation](Client-Core-Matrix.md#ps4-and-ps5-games) is experimental and isn't included.

- Connect to a server on this PC or switch to your LAN library. Each server keeps its own sign-in and saves.
- Browse the wheel and play with a controller or keyboard. Press **F11** or **Alt+Enter** to switch between windowed and full screen.
- Use shaders, bezels, cloud saves and RetroAchievements on supported games and cores. [Compare players](Client-Core-Matrix.md).

The **desktop player** is for playing games. The **Windows Server edition** is for hosting the library. You don’t need both on the same PC. A Docker update won’t install or update the desktop app.
