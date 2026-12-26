# Controls

The redesigned Help page was checked live on 2026-10-07. Topic tabs switch between focused views without jumping down a long page. On smaller screens, every topic stays visible in a wrapping tab bar. These are EmuHub's menu controls; the running game uses its own system/core layout.

| Action | Keyboard | 8BitDo / Xbox labels | PlayStation labels |
| --- | --- | --- | --- |
| Move | Arrow keys | D-pad or left stick | D-pad or left stick |
| Open | Enter | B | Circle |
| Back | Escape | A | Cross |
| Search | `/` | Select | Select |
| Browser game menu | Use the visible menu control | Home / Xbox, or Select + Start | PS, or Select + Start |

Do not infer a button's physical position from another controller family's lettering. Help has separate 8BitDo, Xbox and PlayStation diagrams. Saved mappings can change the defaults.

![Live EmuHub Help with keyboard and controller reference](assets/help-controls.jpg)

*Refreshed after the topic-layout update: live signed-out Help, 2026-10-07. No account or private deployment fields are shown.*

## Inside a game

Open **Help → System controls**, choose the system and core, then choose Keyboard or Gamepad. In Gamepad view, choose 8BitDo, Xbox or PlayStation beside the diagram to match the button labels. Your system/core selection stays in place when switching topics; browser Back returns to the previous topic or selection. Computer systems may offer an **Input: Keyboard / Gamepad** selector. Click the game once if it needs focus. Escape may release mouse capture rather than exit.

**Home/Guide or Select + Start opens the browser-game menu.** The shortcut can be changed per controller. Native emulator menus vary; do not assume this gesture works in every standalone provider.

ScummVM uses mouse-oriented controls and dedicated Player tools for its native save/load menu, keyboard and mouse capture. Its native game saves are separate from emulator save states. The October 7 live check found that changing Mouse capture On → Off restarted the player; the fix is source-tested but not deployed. A later game-area click displaced the in-game cursor to the top instead of selecting the clicked location. Correct pointer move/click/drag and gamepad controls remain unqualified. See [ScummVM limits](DOS-and-ScummVM.md).

![Live PlayStation gamepad matrix and controller diagram in System controls](assets/help-system-controls.jpg)

*Choose a system and core to see its starting controls. This live view shows PlayStation with `pcsx_rearmed`, Gamepad input and PlayStation button labels; it is a controls reference, not a gameplay test.*

For more than one player, test each controller in a multiplayer game. Pad detection and wheel navigation do not establish a system's maximum player count. The [catalog](Systems.md) keeps that qualification separate.

## Wolfenstein 3D / ECWolf keyboard check

In the October 7 public Mac Chrome replay, **Enter** selected New Game, Episode 1 and difficulty, **Arrow Up** moved forward, and **Control** fired (ammo 8 → 7). These are the tested actions; mouse pointer lock, physical gamepad, saves and sustained play remain pending.

The live panel still showed generic WASD/Space guidance. A `wolf3d`-only source correction labels **Arrows — Move**, **Control — Fire**, **Enter — Choose** and **Esc — Game menu**; it passed 20/20 focused NAS tests but **is not deployed**. This changes guide text, not actual key bindings. Do not use the generic Space label as proof of ECWolf firing. See [the exact qualification scope](Web-Qualification.md).

## Doom / PrBoom input modes

The latest DOOM v1.9 Chrome check rendered title/demo, but focused **Enter/Escape in raw Keyboard mode did not open the native menu**. After switching through the normal restart flow, **Enter in Gamepad/retropad mode opened New Game**. This keyboard action in retropad mode is not a physical-gamepad pass. Raw mode was restored before closing the test.

The Doom-only device-selection source candidate passed 2/2 focused NAS checks but **is not deployed or browser-qualified**. Raw menu, movement and firing plus retropad regression tests remain pending. Keep the earlier limited gameplay observation separate from this unresolved input-mode check; see [qualification details](Web-Qualification.md).

## MSX / blueMSX mapped-input limit

In the latest 10-Yard Fight browser check, **X in Gamepad/retropad mode opened the virtual keyboard**, rather than the advertised B/fire action; Shift closed it. The game field rendered, but action/steering and physical-gamepad controls remain unqualified.

The earlier bridge-only candidate passed 4/4 source-contract tests but **failed the isolated canary: X still opened the keyboard**. A revised device/mapping canary suppressed the popup on a short tap without proving start, steering or fire. Neither candidate is fixed, deployed or release-qualified. Both generations still need held-input X/Z, intentional keyboard-toggle, directional/action and raw-mode checks plus physical-gamepad replay; earlier public MSX2 raw start/frame evidence remains intact. See [the input-mode diagnosis](Web-Qualification.md).
