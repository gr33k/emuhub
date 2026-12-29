# PS5 emulators and cores

Install EmuHub once. It chooses an emulator when you start a game. You don’t need to install the projects listed here separately. Some systems still need their own BIOS, firmware or game data.

[PS5 client guide](https://github.com/gr33k/emuhub/wiki/PS5-Client) · [Compare clients](https://github.com/gr33k/emuhub/wiki/Clients)

This list covers the **PS5 Beta 1 candidate**. It includes [RetroArch for PS5](https://github.com/gr33k/EmuHub-PS5-RetroArch) with **67 cores** and **8 dedicated emulators**. A core is the part of RetroArch that runs a particular system or game engine. Several cores can run more than one system, and some systems have more than one core. Inclusion here doesn’t guarantee that every game or feature works.

## Dedicated emulators

The links open the source projects. For PlayStation 2, the disc launcher is separate from the RetroArch cores listed below.

| System | Emulator |
| --- | --- |
| Nintendo Switch | [ProsperoEden](https://github.com/gr33k/EmuHub-ProsperoEden) |
| Nintendo Switch 2 | [EglantinePS5](https://github.com/gr33k/EglantinePS5) |
| Nintendo Wii U | [PS5-ECAM](https://github.com/gr33k/EmuHub-PS5-ECAM) |
| PlayStation 2 discs | [PS5SX2](https://github.com/gr33k/EmuHub-PS5SX2) |
| PlayStation 3 | [RPCS3 for PS5](https://github.com/gr33k/EmuHub-rpcs3-PS5) |
| PlayStation Vita | [Vita3K for PS5](https://github.com/gr33k/EmuHub-Vita3K-PS5) |
| Xbox | [XPSemu](https://github.com/gr33k/EmuHub-XPSemu) |
| Xbox 360 | [PS5X360](https://github.com/gr33k/EmuHub-PS5X360) |

## RetroArch cores

Use the system name to find a core. The ID helps identify the exact build when reporting a problem. If several cores are listed for a system, the order doesn’t indicate a preference.

### Consoles and handhelds

| System | Core | ID |
| --- | --- | --- |
| 3DO | Opera | `opera` |
| Arduboy | Ardens | `ardens` |
| Atari 2600 | Stella | `stella` |
| Atari 5200 | a5200 | `a5200` |
| Atari 7800 | ProSystem | `prosystem` |
| Atari Jaguar | Virtual Jaguar | `virtualjaguar` |
| Atari Lynx | Handy | `handy` |
| Bandai Tamagotchi P1 | TamaLIBretro | `tamalibretro` |
| Bandai WonderSwan / Color | Beetle WonderSwan | `mednafen_wswan` |
| ColecoVision / ADAM | Gearcoleco | `gearcoleco` |
| Fairchild Channel F | FreeChaF | `freechaf` |
| GCE Vectrex | vecx | `vecx` |
| Handheld LCD games | GW | `gw` |
| Magnavox Odyssey² / Philips Videopac+ | O2EM | `o2em` |
| Mattel Intellivision | FreeIntv | `freeintv` |
| NEC PC Engine / TurboGrafx-16, CD and SuperGrafx | Beetle PCE | `mednafen_pce` |
| NEC PC-FX | Beetle PC-FX | `mednafen_pcfx` |
| Nintendo 3DS | Azahar | `azahar` |
| Nintendo 64 | Mupen64Plus-Next | `mupen64plus_next` |
| Nintendo DS | DeSmuME | `desmume` |
| Nintendo DS | melonDS DS | `melondsds` |
| Nintendo Game Boy, Game Boy Color and Game Boy Advance | mGBA | `mgba` |
| Nintendo GameCube / Wii | Dolphin | `dolphin` |
| Nintendo NES / Famicom | FCEUmm | `fceumm` |
| Nintendo Pokémon Mini | PokeMini | `pokemini` |
| Nintendo SNES / Super Famicom | Snes9x | `snes9x` |
| Nintendo Virtual Boy | Beetle VB | `mednafen_vb` |
| Philips CD-i | SAME CDi | `same_cdi` |
| Sega Dreamcast / NAOMI | Flycast | `flycast` |
| Sega Master System, Game Gear, Genesis / Mega Drive and Sega CD | Genesis Plus GX | `genesis_plus_gx` |
| Sega Master System, Game Gear, Genesis / Mega Drive, Sega CD and 32X | PicoDrive | `picodrive` |
| Sega Saturn | Beetle Saturn | `mednafen_saturn` |
| SNK Neo Geo CD | NeoCD | `neocd` |
| SNK Neo Geo Pocket / Color | Beetle NeoPop | `mednafen_ngp` |
| Sony PlayStation | Beetle PSX HW | `mednafen_psx_hw` |
| Sony PlayStation | SwanStation | `swanstation` |
| Sony PlayStation 2 | LRPS2 | `pcsx2` |
| Sony PlayStation 2 | PS5SX2 | `ps5sx2` |
| Sony PlayStation Portable | PPSSPP | `ppsspp` |

### Arcade

| System | Core | ID |
| --- | --- | --- |
| Arcade | FinalBurn Neo | `fbneo` |
| Arcade | MAME | `mame` |
| Arcade | MAME 2003-Plus | `mame2003_plus` |
| Capcom CPS-2 | FinalBurn Alpha 2012 CPS-2 | `fbalpha2012_cps2` |

### Computers

| System | Core | ID |
| --- | --- | --- |
| Amstrad CPC / GX4000 | Caprice32 | `cap32` |
| Commodore Amiga | PUAE | `puae` |
| Commodore 64 | VICE x64sc | `vice_x64sc` |
| Commodore 128 | VICE x128 | `vice_x128` |
| Commodore PET | VICE xpet | `vice_xpet` |
| Commodore Plus/4 | VICE xplus4 | `vice_xplus4` |
| Commodore VIC-20 | VICE xvic | `vice_xvic` |
| DOS | DOSBox Pure | `dosbox_pure` |
| MSX, SVI, ColecoVision and Sega SG-1000 | blueMSX | `bluemsx` |
| NEC PC-88 | QUASI88 | `quasi88` |
| Philips P2000T | M2000 | `m2000` |
| Sharp X1 | X Millennium | `x1` |
| Sinclair ZX81 | EightyOne | `81` |
| Sinclair ZX Spectrum | Fuse | `fuse` |

### Game engines and fantasy consoles

| Game or platform | Core | ID |
| --- | --- | --- |
| Adventure games | ScummVM | `scummvm` |
| Doom | PrBoom | `prboom` |
| LowRes NX | LowRes NX | `lowresnx` |
| PICO-8 | Retro8 | `retro8` |
| Quake | TyrQuake | `tyrquake` |
| Quake II | vitaQuake 2 | `vitaquake2` |
| Quake II — Ground Zero | vitaQuake 2 Rogue | `vitaquake2-rogue` |
| Quake II — The Reckoning | vitaQuake 2 Xatrix | `vitaquake2-xatrix` |
| TIC-80 | TIC-80 | `tic80` |
| Wolfenstein 3D | ECWolf | `ecwolf` |
