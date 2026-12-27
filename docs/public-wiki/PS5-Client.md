# EmuHub on PlayStation 5

[Check availability and downloads](https://emuhub.tv/clients/#ps5)

The PS5 client requires a jailbroken console. We’ve tested firmware **4.03** with a DualSense controller. Other firmware versions may work, but we haven’t confirmed them.

Browse the same wheel you use in your browser, pick a game with your DualSense and play it on the console. Your server hosts the library. The PS5 runs the game.

## First setup

Enable LAN HTTPS on the server and pair the console directly on your local network. Sign in with a player allowed on that console. For games that need system files, check [BIOS and firmware](BIOS-and-Firmware.md) in Admin before launching.

Seeing games on the wheel confirms that the client can read your library. It does not mean the console has the files its emulator needs. The nightly server can report BIOS availability to compatible clients, but the console still checks its own setup.

## Games we’ve launched on PS5

We’ve used the same console for *1941: Counter Attack* on SuperGrafx and the games below. These are examples of games that have started on hardware. Some reached the title screen or menu; performance and controls vary by game.

| System | Game |
| --- | --- |
| [Nintendo 3DS](System-3ds.md) | *Harvest Moon: The Lost Valley* |
| [Nintendo GameCube](System-gamecube.md) | *The Legend of Zelda: Collector’s Edition* |
| [Nintendo Switch](System-switch.md) | *Arcade Archives Donkey Kong* |
| [Nintendo Switch 2](System-switch2.md) | *Splatoon Raiders* |
| [Nintendo Wii](System-wii.md) | *The Legend of Zelda: Skyward Sword* |
| [Nintendo Wii U](System-wiiu.md) | *007 Legends* |
| [PlayStation 2](System-ps2.md) | *Avatar: The Last Airbender – Into the Inferno* |
| [PlayStation 3](System-ps3.md) | *Borderlands 2* |
| [PlayStation Vita](System-vita.md) | *Gravity Rush* |
| [Xbox](System-xbox.md) | *007: NightFire* |
| [Xbox 360](System-xbox360.md) | *The Amazing Spider-Man 2* |

For *Skyward Sword* on Wii, the right stick moves the pointer. For Switch 2, see [how to organize NUP packages](System-switch2.md).

## Do I need another server?

No. The PS5 app connects to your EmuHub server over your home network. Keep Admin and console access on your LAN. You don't need to forward any ports to connect on your home network.

## Where do I get the app?

Check the [PS5 listing](https://emuhub.tv/clients/#ps5) for the latest public version and package. If there’s no download yet, the app isn’t publicly available. The [server](Release-Status.md) updates separately.

These emulator projects are components, **not** the EmuHub installer: [RetroArch for PS5](https://github.com/gr33k/EmuHub-PS5-RetroArch), [PS5SX2](https://github.com/gr33k/EmuHub-PS5SX2) and [Vita3K for PS5](https://github.com/gr33k/EmuHub-Vita3K-PS5).

[Other clients](Clients.md) · [System and core matrix](Client-Core-Matrix.md) · [Back to the guide](Home.md)
