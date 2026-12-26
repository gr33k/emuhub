# Windows desktop development

For EmuHub v1 Beta on a Windows PC, open the [Web Player](Frontend.md) in your browser. No Windows installer is included. The separate desktop app is in development. The notes below describe its providers, not the browser.

| Provider | Systems | Qualification boundary |
| --- | --- | --- |
| PCSX2 | PS2 | Controller gameplay has prior evidence; native cloud round-trip testing remains open. |
| PPSSPP | PSP | Verify title launch, controller input, saves and return. |
| RPCS3 | PS3 | Firmware, title compatibility and controller mapping need exact-build checks. |
| Dolphin | GameCube / Wii | Verify game picture, audio, controls and sustained speed. |
| xemu | Original Xbox | Native play has prior evidence; a portable cloud-save strategy is not qualified. |
| Azahar | 3DS | Active integration work; do not infer an end-to-end frontend pass from broker installation. |
| Cemu / Vita3K | Wii U / Vita | Native-only registry entries; gameplay and provider setup remain separate open gates. |

Use the wheel's fullscreen control or **Ctrl + Alt + F**. Desktop Settings manages connection, storage and providers. Server Configs contains supported native display settings. Features vary with the installed build; an updated server does not upgrade a desktop installer.

Browser games advertise Home/Guide or Select + Start for EmuHub's menu. Standalone provider controls vary. Test clean Exit and wheel return before a long game session, and preserve local saves when a sync operation fails.
