# During a game

In browser games, press **Home/Guide** or **Select + Start** to open EmuHub's menu. The deployed Help page advertises this shortcut; native providers have their own menu support.

Use the actions exposed by the active player:

| Action | Check before relying on it |
| --- | --- |
| Resume | Input returns to the game after closing the menu. |
| Exit | Game closes, save work completes, and the correct wheel returns. |
| Controls | Mapping applies to this controller and this runtime. |
| Save / Load | The core actually supports state serialization; states are not the same as in-game saves. |
| Cheats / achievements | The exact game, core and account policy permit the feature. |
| Video / shaders / core options | The selected runtime implements the option and the device can sustain it. |

Unavailable actions may be hidden or explained by the player. Do not treat a visible button as a test pass. For ScummVM, use native save/load through Player tools. For Windows standalone emulators, use the provider's supported menu and check the return path before a long session.

For ScummVM, save before changing mouse capture. Earlier tests found misplaced clicks and a restart on changing capture. [ScummVM notes](DOS-and-ScummVM.md)
