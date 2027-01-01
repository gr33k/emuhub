import { useEffect, useMemo, useRef, useState } from "react";
import { Gamepad2, Keyboard, MousePointer2 } from "lucide-react";
import { ControllerDiagram } from "@/components/help/ControllerDiagram";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  STANDARD_GAMEPAD_BUTTON_TEMPLATE,
  resolveGamepadProfile,
  type GamepadFamily,
  type GamepadLike,
} from "@/lib/gamepadProfiles";
import { resolvePlayerControlProfile, type PlayerControlVisual } from "@/lib/playerControlProfiles";
import { readMenuShortcutPreference, writeMenuShortcutPreference, type MenuShortcut } from "@/lib/gamepadMenuShortcut";
import { readStandardGamepadState } from "@/lib/gamepadInput";
import type { CdiStick } from "@/lib/cdiPointer";

interface GamepadSnapshot extends GamepadLike {
  id: string;
  index: number;
  mapping: string;
  connected: boolean;
  buttonCount: number;
  axisCount: number;
}

interface PendingRestartChange {
  title: string;
  description: string;
  apply: () => void;
}

function readConnectedGamepads(): GamepadSnapshot[] {
  try {
    return Array.from(navigator.getGamepads?.() || [])
      // WebView2 can enumerate UPS/monitor USB interfaces as connected
      // "gamepads" with no buttons. They are not usable controllers.
      .filter((gamepad): gamepad is Gamepad => Boolean(gamepad?.connected && gamepad.buttons?.length))
      .map((gamepad) => ({
        id: gamepad.id,
        index: gamepad.index,
        mapping: gamepad.mapping,
        connected: gamepad.connected,
        buttonCount: gamepad.buttons.length,
        axisCount: gamepad.axes.length,
      }));
  } catch {
    return [];
  }
}

function snapshotSignature(gamepads: GamepadSnapshot[]) {
  return gamepads
    .map((gamepad) => [gamepad.index, gamepad.id, gamepad.mapping, gamepad.buttonCount, gamepad.axisCount].join(":"))
    .join("|");
}

const TEMPLATE_ROWS = [
  { label: "Face", entries: STANDARD_GAMEPAD_BUTTON_TEMPLATE.face },
  { label: "Shoulders", entries: STANDARD_GAMEPAD_BUTTON_TEMPLATE.shoulders },
  { label: "D-pad", entries: STANDARD_GAMEPAD_BUTTON_TEMPLATE.dpad },
  { label: "System", entries: STANDARD_GAMEPAD_BUTTON_TEMPLATE.system },
];

const FAMILY_LABELS = {
  "8bitdo": "8BitDo",
  playstation: "PlayStation",
  xbox: "Xbox",
  generic: "Generic",
} as const;

function eightBitDoModeHint() {
  const platform = `${navigator.platform || ""} ${navigator.userAgent || ""}`;
  if (/Mac|iPhone|iPad/i.test(platform)) return "SN30 Pro: power on with Start+A for the macOS positional mapping.";
  if (/Android/i.test(platform)) return "SN30 Pro: power on with Start+B for Android.";
  return "SN30 Pro: power on with Start+X for Windows/XInput.";
}

function Keycap({ keyName, action, wide = false }: { keyName: string; action: string; wide?: boolean }) {
  return (
    <div className={`${wide ? "min-w-16" : "min-w-10"} rounded-md border border-cyan-200/25 bg-slate-950/80 px-2 py-1.5 text-center shadow-[inset_0_-2px_0_rgba(34,211,238,0.12)]`}>
      <div className="text-[11px] font-bold text-white">{keyName}</div>
      <div className="mt-0.5 text-[8px] font-semibold uppercase tracking-wide text-cyan-200/75">{action}</div>
    </div>
  );
}

function CompactKeyboardDiagram({ visual = "standard", gameId = "", systemId = "" }: { visual?: PlayerControlVisual; gameId?: string; systemId?: string }) {
  if (systemId === "xbox360") {
    return (
      <div className="space-y-2 rounded-xl border border-cyan-300/15 bg-slate-950/80 p-3">
        <div className="flex flex-wrap gap-1.5"><Keycap keyName="W A S D" action="Move" wide /><Keycap keyName="Arrows" action="Look" wide /><Keycap keyName="F" action="Fire" /><Keycap keyName="Q" action="Aim" /></div>
        <div className="flex flex-wrap gap-1.5"><Keycap keyName="Space / Enter" action="Xbox A" wide /><Keycap keyName="C" action="Xbox B" /><Keycap keyName="E" action="Xbox X" /><Keycap keyName="R" action="Xbox Y" /></div>
        <div className="flex flex-wrap gap-1.5"><Keycap keyName="Tab" action="Start" /><Keycap keyName="Backspace" action="Back" wide /><Keycap keyName="Shift" action="LB" /><Keycap keyName="G" action="RB" /><Keycap keyName="Alt+F4" action="Exit" wide /></div>
        <p className="text-[10px] text-slate-400">Ctrl / V click the sticks; I J K L is the D-pad. A saved custom Xenia profile can change these defaults.</p>
      </div>
    );
  }
  const sega = visual === "sega-six";
  const arcade = visual === "arcade-six";
  const n64 = visual === "n64";
  const playstation = visual === "playstation";
  const psxWorldIsNotEnough = playstation && /007.*world.*not.*enough/i.test(gameId);
  const dualAnalog = visual === "dual-analog";
  const twoButton = visual === "nes";
  if (visual === "computer") {
    const wolf3d = systemId === "wolf3d";
    return (
      <div className="rounded-xl border border-cyan-300/15 bg-[radial-gradient(circle_at_top,rgba(34,211,238,0.08),transparent_55%)] p-3">
        <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
          <div className="space-y-1.5">
            {wolf3d ? (
              <>
                <div className="flex flex-wrap gap-1.5"><Keycap keyName="Arrows" action="Move" wide /><Keycap keyName="Control" action="Fire" wide /></div>
                <div className="flex flex-wrap gap-1.5"><Keycap keyName="Enter" action="Choose" wide /><Keycap keyName="Esc" action="Game menu" wide /></div>
              </>
            ) : (
              <>
                <div className="flex flex-wrap gap-1.5"><Keycap keyName="W A S D" action="Move" wide /><Keycap keyName="Space" action="Action" wide /></div>
                <div className="flex flex-wrap gap-1.5"><Keycap keyName="Enter" action="Start" wide /><Keycap keyName="Esc" action="Game menu" wide /></div>
              </>
            )}
          </div>
          <div className="grid grid-cols-3 gap-1 self-center text-center text-[11px] font-bold text-slate-100">
            <span /><span className="rounded border border-white/15 bg-white/5 px-2 py-1">↑</span><span />
            <span className="rounded border border-white/15 bg-white/5 px-2 py-1">←</span><span className="rounded border border-white/15 bg-white/5 px-2 py-1">↓</span><span className="rounded border border-white/15 bg-white/5 px-2 py-1">→</span>
          </div>
        </div>
        <p className="mt-2 text-[9px] leading-4 text-slate-400">Native keyboard mode passes the rest of the laptop keyboard directly to the emulated computer.</p>
      </div>
    );
  }
  return (
    <div className="rounded-xl border border-cyan-300/15 bg-[radial-gradient(circle_at_top,rgba(34,211,238,0.08),transparent_55%)] p-3">
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-1.5">
          <div className="flex gap-1.5">
            {sega ? <><Keycap keyName="A" action="X" /><Keycap keyName="S" action="Y" /><Keycap keyName="D" action="Z" /></> : arcade ? <><Keycap keyName="A" action="Button 4" /><Keycap keyName="S" action="Button 5" /><Keycap keyName="D" action="Button 6" /></> : n64 ? <><Keycap keyName="W A S D" action="C buttons" wide /><Keycap keyName="Q" action="L" /><Keycap keyName="W" action="R" /></> : playstation ? <><Keycap keyName="Q" action="L1" /><Keycap keyName="W" action={psxWorldIsNotEnough ? "R1 / Aim" : "R1"} wide /><Keycap keyName="E" action="L2" /><Keycap keyName="R" action="R2" /></> : dualAnalog ? <><Keycap keyName="Q" action="L" /><Keycap keyName="W" action="R" /></> : <><Keycap keyName="Q" action="L" /><Keycap keyName="W" action="R" /></>}
          </div>
          <div className="flex gap-1.5">
            {sega ? <><Keycap keyName="Z" action="A" /><Keycap keyName="X" action="B" /><Keycap keyName="C" action="C" /></> : arcade ? <><Keycap keyName="Z" action="Button 1" /><Keycap keyName="X" action="Button 2" /><Keycap keyName="C" action="Button 3" /></> : twoButton ? <><Keycap keyName="Z" action="B" /><Keycap keyName="X" action="A" /></> : n64 ? <><Keycap keyName="Z" action="B" /><Keycap keyName="X" action="A" /><Keycap keyName="C / V" action="C buttons" wide /></> : playstation ? <><Keycap keyName="A" action="Square" /><Keycap keyName="S" action="Triangle" /></> : <><Keycap keyName="A" action="Y" /><Keycap keyName="S" action="X" /></>}
          </div>
          {!sega && !arcade && !twoButton && !n64 && <div className="flex gap-1.5">{playstation ? <><Keycap keyName="Z" action={psxWorldIsNotEnough ? "Cross / Fire" : "Cross"} wide={psxWorldIsNotEnough} /><Keycap keyName="X" action="Circle" /></> : <><Keycap keyName="Z" action="B" /><Keycap keyName="X" action="A" /></>}</div>}
        </div>
        <div className="grid grid-cols-3 gap-1 text-center text-[11px] font-bold text-slate-100">
          <span /><span className="rounded border border-white/15 bg-white/5 px-2 py-1">↑</span><span />
          <span className="rounded border border-white/15 bg-white/5 px-2 py-1">←</span><span className="rounded border border-white/15 bg-white/5 px-2 py-1">↓</span><span className="rounded border border-white/15 bg-white/5 px-2 py-1">→</span>
        </div>
      </div>
      <div className="mt-2 flex flex-wrap gap-1.5"><Keycap keyName="Shift" action={sega ? "Mode" : arcade ? "Coin / Select" : "Select"} wide /><Keycap keyName="Enter" action="Start" wide />{playstation && <Keycap keyName="Arrows" action="D-pad" wide />}{dualAnalog && <Keycap keyName="Arrows" action="D-pad" wide />}</div>
    </div>
  );
}

function CompactGamepadDiagram({ family, visual = "standard", systemId = "" }: { family: GamepadFamily; visual?: PlayerControlVisual; systemId?: string }) {
  const diagramFamily = family === "xbox" || family === "playstation" ? family : "8bitdo";
  return (
    <div className="mx-auto w-full max-w-[22rem] [&_svg]:h-auto [&_svg]:w-full">
      <ControllerDiagram family={diagramFamily} />
      {systemId === "vb" && (
        <div className="mt-1.5 grid grid-cols-2 gap-x-3 gap-y-1 text-[10px] text-slate-300">
          <span>Left D-pad: D-pad</span><span>Actions: B / A</span>
          <span>Triggers: L1 / R1</span><span>Right D-pad: L2 / R2 / L3 / R3</span>
          <span className="col-span-2 text-slate-500">Beetle VB defaults; a saved remap can change them. Right stick directions need the core option enabled.</span>
        </div>
      )}
      {visual === "arcade-six" && (
        <div className="mt-1 text-center text-[9px] font-semibold tracking-wide text-blue-100/75">
          B · A · R1 = 1 · 2 · 3 &nbsp;|&nbsp; Y · X · L1 = 4 · 5 · 6
        </div>
      )}
    </div>
  );
}

interface ControllerSupportPanelProps {
  cdiStick?: CdiStick;
  onCdiStickChange?: (stick: CdiStick) => void;
  systemId?: string;
  gameId?: string;
  coreId?: string;
  inputMode?: "raw" | "retropad";
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  inputModeAvailable?: boolean;
  onInputModeChange?: (mode: "raw" | "retropad") => void;
  onRequestControlMapping?: () => void;
  pc88DirectionMode?: "arrows" | "numpad";
  onPc88DirectionModeChange?: (mode: "arrows" | "numpad") => void;
  c64Joyport?: "1" | "2";
  onC64JoyportChange?: (port: "1" | "2") => void;
  plus4Joyport?: "1" | "2";
  onPlus4JoyportChange?: (port: "1" | "2") => void;
  viceFastLoadEnabled?: boolean;
  onViceFastLoadChange?: (enabled: boolean) => void;
  displayAspect?: "4:3" | "widescreen";
  onDisplayAspectChange?: (aspect: "4:3" | "widescreen") => void;
  onRequestFullscreen?: () => void;
}

const QUAKE_KEYBOARD_ROWS = [
  { label: "Move", value: "WASD or arrow keys" },
  { label: "Look", value: "Mouse · PgUp/PgDn · X/Z aliases" },
  { label: "Fire", value: "Left click or Left/Right Ctrl" },
  { label: "Jump", value: "Space" },
  { label: "Run", value: "Left/Right Shift" },
  { label: "Swim", value: "F up · C down" },
  { label: "Weapons", value: "1–8 · mouse wheel" },
  { label: "Menu", value: "Escape" },
];

const QUAKE2_KEYBOARD_ROWS = [
  { label: "Move", value: "WASD" },
  { label: "Look", value: "Mouse" },
  { label: "Fire", value: "Left click" },
  { label: "Jump", value: "Space" },
  { label: "Crouch", value: "Left Ctrl" },
  { label: "Run", value: "Left Shift" },
  { label: "Inventory", value: "Tab · Q/E · R use · V drop" },
  { label: "Weapon", value: "F next weapon" },
  { label: "Menu", value: "Escape" },
];

const GENERIC_COMPUTER_KEYBOARD_ROWS = [
  { label: "Keyboard", value: "Native letters, numbers, punctuation and function keys" },
  { label: "Move", value: "Arrow keys; many games also support WASD" },
  { label: "Action", value: "Space, Enter, Z or X depending on the original game" },
  { label: "Menu", value: "Escape stays available to the emulated computer" },
];

const GENERIC_COMPUTER_GAMEPAD_ROWS = [
  { label: "Move", value: "D-pad or left stick" },
  { label: "Actions", value: "A / B / X / Y use the core's standard RetroPad mapping" },
  { label: "System", value: "Start and Select map to the emulated machine's common start/menu keys" },
  { label: "Keyboard", value: "Switch to Keyboard mode when a title needs text or uncommon keys" },
];

const ARCADE_CONTROL_ROWS = [
  { label: "Move", value: "Arrow keys or D-pad / left stick" },
  { label: "Actions", value: "Z X C = buttons 1–3 · A S D = buttons 4–6" },
  { label: "System", value: "Shift = coin/select · Enter = start" },
  { label: "States", value: "F5 quick save · F8 quick load · F6 change slot" },
];

const PC88_KEYBOARD_ROWS = [
  { label: "Keyboard", value: "Full PC-88 keyboard · letters, numbers, Space, Enter" },
  { label: "Disk 1", value: "Option + Left/Right" },
  { label: "Disk 2", value: "Option + Shift + Left/Right" },
  { label: "Function", value: "F1–F10 · Home · Insert/Delete · Page Up/Down" },
];

const PC88_GAMEPAD_ROWS = [
  { label: "D-pad", value: "Standard directional movement" },
  { label: "A / B", value: "X / Z keys" },
  { label: "X / Y", value: "Left Shift / Space" },
  { label: "Start", value: "Enter" },
  { label: "Select", value: "I key" },
  { label: "L / R", value: "Hold + D-pad Left/Right to cycle Drive 1 / 2" },
];

const P2000_KEYBOARD_ROWS = [
  { label: "Keyboard", value: "Full Philips P2000T keyboard passthrough" },
  { label: "Move", value: "Arrow keys" },
  { label: "Action", value: "Space" },
  { label: "Start", value: "F1" },
  { label: "Stop", value: "F2" },
  { label: "Search", value: "F3" },
];

const P2000_GAMEPAD_ROWS = [
  { label: "D-pad", value: "Arrow keys" },
  { label: "A / B", value: "Space" },
  { label: "Start", value: "START key" },
  { label: "Select", value: "STOP key" },
  { label: "L / L2", value: "Hold to open the on-screen key selector" },
];

const C128_KEYBOARD_ROWS = [
  { label: "Keyboard", value: "Full Commodore 128 keyboard passthrough" },
  { label: "40 / 80", value: "F7 toggles VIC-II / VDC display" },
  { label: "Joyport", value: "Right Control switches joystick ports" },
  { label: "Status", value: "F12 toggles the VICE status bar" },
  { label: "Reset", value: "End" },
  { label: "Disks", value: "Use the player toolbar Disk Control" },
];

const C128_GAMEPAD_ROWS = [
  { label: "D-pad", value: "Joystick movement" },
  { label: "B / A", value: "Fire 1 / Fire 2" },
  { label: "X", value: "Space" },
  { label: "L2 / R2", value: "RUN/STOP / RETURN" },
  { label: "Select", value: "Toggle virtual keyboard" },
  { label: "Disks", value: "Use the player toolbar Disk Control" },
];

const C64_KEYBOARD_ROWS = [
  { label: "Keyboard", value: "Full Commodore 64 keyboard passthrough" },
  { label: "Joyport", value: "Right Control switches joystick ports" },
  { label: "Status", value: "F12 toggles the VICE status bar" },
  { label: "Reset", value: "End" },
  { label: "Disks", value: "Use the player toolbar Disk Control" },
];

const C64_GAMEPAD_ROWS = [
  { label: "Move", value: "Gamepad D-pad or keyboard arrow keys" },
  { label: "Fire 1", value: "Gamepad B or keyboard X" },
  { label: "Fire 2", value: "Gamepad A or keyboard Z" },
  { label: "Space", value: "Gamepad X" },
  { label: "System", value: "L2 RUN/STOP · R2 RETURN · Select virtual keyboard" },
  { label: "Disks", value: "Use the player toolbar Disk Control" },
];

const VIC20_KEYBOARD_ROWS = [
  { label: "Keyboard", value: "Full Commodore VIC-20 keyboard passthrough" },
  { label: "Status", value: "F12 toggles the VICE status bar" },
  { label: "Reset", value: "End" },
];

const VIC20_GAMEPAD_ROWS = [
  { label: "Move", value: "Gamepad D-pad or keyboard arrow keys" },
  { label: "Fire 1", value: "Gamepad B or keyboard X" },
  { label: "Fire 2", value: "Gamepad A or keyboard Z" },
  { label: "Space", value: "Gamepad X" },
  { label: "System", value: "L2 RUN/STOP · R2 RETURN · Select virtual keyboard" },
];

const PLUS4_KEYBOARD_ROWS = [
  { label: "Keyboard", value: "Full Commodore Plus/4 keyboard passthrough" },
  { label: "Joyport", value: "Right Control switches joystick ports" },
  { label: "Status", value: "F12 toggles the VICE status bar" },
  { label: "Reset", value: "End" },
  { label: "Disks", value: "Use the player toolbar Disk Control" },
];

const PLUS4_GAMEPAD_ROWS = [
  { label: "Move", value: "Gamepad D-pad or keyboard arrow keys" },
  { label: "Fire 1", value: "Gamepad B or keyboard X" },
  { label: "Fire 2", value: "Gamepad A or keyboard Z" },
  { label: "Space", value: "Gamepad X" },
  { label: "System", value: "L2 RUN/STOP · R2 RETURN · Select virtual keyboard" },
  { label: "Disks", value: "Use the player toolbar Disk Control" },
];

const PET_KEYBOARD_ROWS = [
  { label: "Keyboard", value: "Full Commodore PET keyboard passthrough" },
  { label: "Status", value: "F12 toggles the VICE status bar" },
  { label: "Reset", value: "End" },
  { label: "Disks", value: "Use the player toolbar Disk Control" },
];

const PET_BOMBER_KEYBOARD_ROWS = [
  { label: "Climb", value: "Arrow Up (PET [ key)" },
  { label: "Descend", value: "Arrow Down (PET ] key)" },
  { label: "Bomb", value: "Space or 0" },
  { label: "Air mine", value: "-" },
  { label: "Cannon", value: "=" },
  { label: "Movement", value: "Bomber flies horizontally automatically" },
];

const PET_GAMEPAD_ROWS = [
  { label: "Keyboard", value: "Select opens the VICE virtual keyboard" },
  { label: "Navigate", value: "D-pad moves · B presses · A changes opacity" },
  { label: "Typing", value: "X sends Space · Start sends Return" },
  { label: "Disks", value: "Use the player toolbar Disk Control" },
];

const PET_BOMBER_GAMEPAD_ROWS = [
  { label: "Climb", value: "D-pad Up" },
  { label: "Descend", value: "D-pad Down" },
  { label: "Bomb", value: "B (Space) or Y (0)" },
  { label: "Air mine", value: "X (-)" },
  { label: "Cannon", value: "A (=)" },
  { label: "Keyboard", value: "Select opens the VICE virtual keyboard" },
];

export function ControllerSupportPanel({
  cdiStick,
  onCdiStickChange,
  systemId = "",
  gameId = "",
  coreId = "",
  inputMode = "retropad",
  open = false,
  onOpenChange = () => {},
  inputModeAvailable = false,
  onInputModeChange,
  onRequestControlMapping,
  pc88DirectionMode = "arrows",
  onPc88DirectionModeChange,
  c64Joyport = "2",
  onC64JoyportChange,
  plus4Joyport = "1",
  onPlus4JoyportChange,
  viceFastLoadEnabled = true,
  onViceFastLoadChange,
  displayAspect,
  onDisplayAspectChange,
  onRequestFullscreen,
}: ControllerSupportPanelProps = {}) {
  const [gamepads, setGamepads] = useState<GamepadSnapshot[]>(readConnectedGamepads);
  const [pendingRestart, setPendingRestart] = useState<PendingRestartChange | null>(null);
  const [panelTab, setPanelTab] = useState<"controls" | "options">("controls");
  const [shortcutPickerOpen, setShortcutPickerOpen] = useState(false);
  const [, refreshShortcut] = useState(0);
  const [capturingButtonFor, setCapturingButtonFor] = useState<string | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const onOpenChangeRef = useRef(onOpenChange);
  onOpenChangeRef.current = onOpenChange;
  const controlProfile = resolvePlayerControlProfile(systemId, coreId);
  const keyboardGame = inputMode === "raw" && (systemId === "quake" || systemId === "quake2")
    ? systemId
    : "";
  const isPc88 = systemId === "pc88";
  const isP2000 = systemId === "p2000";
  const isC64 = systemId === "c64";
  const isVic20 = systemId === "vic20";
  const isPlus4 = systemId === "plus4";
  const isC128 = systemId === "c128";
  const isPet = systemId === "pet";
  const isVice = isC64 || isC128 || isVic20 || isPet || isPlus4;
  const isSegaSixButton = controlProfile.visual === "sega-six";
  const isArcadeSixButton = controlProfile.visual === "arcade-six";
  const isPetBomber = isPet && /^bomber(?:-|$)/i.test(gameId);
  const showNativeKeyboard = inputMode === "raw" && controlProfile.visual === "computer";
  const showPc88Gamepad = isPc88 && inputMode === "retropad";
  const showP2000Gamepad = isP2000 && inputMode === "retropad";
  const showC64Gamepad = isC64 && inputMode === "retropad";
  const showVic20Gamepad = isVic20 && inputMode === "retropad";
  const showPlus4Gamepad = isPlus4 && inputMode === "retropad";
  const showC128Gamepad = isC128 && inputMode === "retropad";
  const showPetGamepad = isPet && inputMode === "retropad";
  const showGenericComputerGamepad = inputModeAvailable
    && inputMode === "retropad"
    && !(showPc88Gamepad || showP2000Gamepad || showC64Gamepad || showVic20Gamepad || showPlus4Gamepad || showC128Gamepad || showPetGamepad);
  const keyboardRows = isC64
    ? C64_KEYBOARD_ROWS
    : isVic20
    ? VIC20_KEYBOARD_ROWS
    : isPlus4
    ? PLUS4_KEYBOARD_ROWS
    : isC128
    ? C128_KEYBOARD_ROWS
    : isPet
    ? [...PET_KEYBOARD_ROWS, ...(isPetBomber ? PET_BOMBER_KEYBOARD_ROWS : [])]
    : isPc88
    ? PC88_KEYBOARD_ROWS
    : isP2000
    ? P2000_KEYBOARD_ROWS
    : keyboardGame === "quake2"
      ? QUAKE2_KEYBOARD_ROWS
      : keyboardGame === "quake"
      ? QUAKE_KEYBOARD_ROWS
      : GENERIC_COMPUTER_KEYBOARD_ROWS;

  useEffect(() => {
    let currentSignature = snapshotSignature(readConnectedGamepads());
    const refresh = () => {
      const next = readConnectedGamepads();
      const nextSignature = snapshotSignature(next);
      if (nextSignature === currentSignature) return;
      currentSignature = nextSignature;
      setGamepads(next);
    };
    const poll = window.setInterval(refresh, 1500);
    window.addEventListener("gamepadconnected", refresh);
    window.addEventListener("gamepaddisconnected", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearInterval(poll);
      window.removeEventListener("gamepadconnected", refresh);
      window.removeEventListener("gamepaddisconnected", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);

  useEffect(() => {
    if (!open) setPendingRestart(null);
    else setPanelTab("controls");
    setShortcutPickerOpen(false);
  }, [open]);

  useEffect(() => {
    if (!open || capturingButtonFor) return;
    let previousAction = '';
    let nextRepeatAt = 0;
    let confirmReleased = false;
    let backReleased = false;
    let selected: HTMLElement | null = null;
    const focusables = () => {
      const root = pendingRestart
        ? document.querySelector<HTMLElement>('[role="alertdialog"]')
        : panelRef.current;
      const selector = shortcutPickerOpen && !pendingRestart
        ? '[data-emuhub-shortcut-option]'
        : 'button:not([disabled]), select:not([disabled])';
      return Array.from(root?.querySelectorAll<HTMLElement>(selector) || [])
        .filter((element) => element.getClientRects().length > 0);
    };
    const focus = (element: HTMLElement) => {
      if (selected && selected !== element) selected.removeAttribute('data-emuhub-gamepad-focus');
      selected = element;
      element.setAttribute('data-emuhub-gamepad-focus', 'true');
      element.focus({ preventScroll: true });
      if (typeof element.scrollIntoView === 'function') element.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    };
    const poll = () => {
      const state = readStandardGamepadState(navigator.getGamepads?.());
      const up = state.up;
      const down = state.down;
      const left = state.left;
      const right = state.right;
      const confirm = state.confirm;
      const back = state.back;
      if (!confirm) confirmReleased = true;
      if (!back) backReleased = true;
      const action = up ? 'up' : down ? 'down' : left ? 'left' : right ? 'right'
        : confirm && confirmReleased ? 'confirm' : back && backReleased ? 'back' : '';
      if (!action) { previousAction = ''; return; }
      const now = performance.now();
      if (action === previousAction && (action === 'confirm' || action === 'back' || now < nextRepeatAt)) return;
      previousAction = action;
      nextRepeatAt = now + (['up', 'down', 'left', 'right'].includes(action) ? 280 : 1000);
      if (action === 'back') {
        if (pendingRestart) setPendingRestart(null);
        else if (shortcutPickerOpen) setShortcutPickerOpen(false);
        else onOpenChangeRef.current(false);
        return;
      }
      if (!pendingRestart && !shortcutPickerOpen && (action === 'left' || action === 'right')) {
        setPanelTab(action === 'left' ? 'controls' : 'options');
        const tabs = Array.from(panelRef.current?.querySelectorAll<HTMLElement>('[role="tab"]') || []);
        const target = tabs[action === 'left' ? 0 : 1];
        if (target) focus(target);
        return;
      }
      if (shortcutPickerOpen && (action === 'left' || action === 'right')) return;
      const options = focusables();
      if (!options.length) return;
      const focused = selected && options.includes(selected) ? selected : document.activeElement as HTMLElement;
      const current = options.indexOf(focused);
      if (action === 'up' || action === 'down') {
        const index = current < 0 ? (action === 'up' ? options.length - 1 : 0)
          : (current + (action === 'up' ? options.length - 1 : 1)) % options.length;
        focus(options[index]);
      } else {
        const target = current >= 0 ? options[current] : options[0];
        focus(target);
        target.click();
      }
    };
    if (shortcutPickerOpen) {
      const preferred = panelRef.current?.querySelector<HTMLElement>('[data-emuhub-shortcut-option][aria-selected="true"]');
      if (preferred) focus(preferred);
    }
    const timer = window.setInterval(poll, 32);
    return () => {
      window.clearInterval(timer);
      selected?.removeAttribute('data-emuhub-gamepad-focus');
    };
  }, [open, pendingRestart, capturingButtonFor, shortcutPickerOpen]);

  useEffect(() => {
    if (!open || !capturingButtonFor) return;
    let frame = 0;
    let released = false;
    const capture = () => {
      const pad = Array.from(navigator.getGamepads?.() || []).find((item) => item?.id === capturingButtonFor);
      const buttons = pad?.buttons || [];
      const pressedIndex = Array.from(buttons).findIndex((button) => button.pressed || button.value > 0.5);
      if (pressedIndex < 0) released = true;
      if (released && pressedIndex >= 0) {
        writeMenuShortcutPreference(capturingButtonFor, { shortcut: 'custom', customButton: pressedIndex });
        refreshShortcut((value) => value + 1);
        setCapturingButtonFor(null);
        return;
      }
      frame = window.requestAnimationFrame(capture);
    };
    frame = window.requestAnimationFrame(capture);
    return () => window.cancelAnimationFrame(frame);
  }, [capturingButtonFor, open]);

  const requestRestart = (change: PendingRestartChange) => {
    setPendingRestart(change);
  };

  const resolved = useMemo(() => gamepads.map((gamepad) => ({
    gamepad,
    profile: resolveGamepadProfile(gamepad),
  })), [gamepads]);
  const detectedFamily: GamepadFamily = resolved[0]?.profile.family || "generic";

  const panelLabel = isC64
    ? "Commodore 64 controls"
    : isVic20
    ? "Commodore VIC-20 controls"
    : isPlus4
    ? "Commodore Plus/4 controls"
    : isC128
    ? "Commodore 128 controls"
    : isPet
    ? "Commodore PET controls"
    : isPc88
    ? "PC-8801 controls"
    : isP2000
    ? "Philips P2000T controls"
    : `${controlProfile.systemName} controls`;

  return (
    <>
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent ref={panelRef} className="max-h-[calc(100vh-2rem)] w-[min(56rem,calc(100vw-2rem))] max-w-[56rem] overflow-y-auto border-white/12 bg-[#07101f] text-slate-100 shadow-2xl">
        <style>{'[data-emuhub-gamepad-focus="true"] { outline: 2px solid #67e8f9 !important; outline-offset: 2px; box-shadow: 0 0 0 5px rgba(34,211,238,.16); }'}</style>
        <DialogHeader>
          <div className="flex flex-wrap items-center justify-between gap-2 pr-7">
            <DialogTitle className="flex items-center gap-2 text-white">
              {showNativeKeyboard ? <Keyboard className="h-4 w-4 text-cyan-300" /> : <Gamepad2 className="h-4 w-4 text-blue-300" />}
              {panelLabel}
            </DialogTitle>
            {(coreId || controlProfile.primaryCore) && (
              <span className="rounded border border-white/10 bg-white/5 px-2 py-0.5 font-mono text-[9px] text-slate-400">
                {coreId || controlProfile.primaryCore}
              </span>
            )}
          </div>
          <DialogDescription className="text-slate-400">
            {isC64
              ? (showNativeKeyboard ? "Native Commodore 64 keyboard mode." : "VICE x64sc joystick and gamepad mode.")
              : isVic20
              ? (showNativeKeyboard ? "Native Commodore VIC-20 keyboard mode." : "VICE xVIC joystick and gamepad mode.")
              : isPlus4
              ? (showNativeKeyboard ? "Native Commodore Plus/4 keyboard mode." : "VICE xPlus4 joystick and gamepad mode.")
              : isC128
              ? (showNativeKeyboard ? "Native Commodore 128 keyboard mode." : "VICE x128 standard gamepad mode.")
              : isPet
              ? (showNativeKeyboard ? "Native Commodore PET keyboard mode." : "VICE xPET keyboard-friendly gamepad mode.")
              : isPc88
              ? (showNativeKeyboard ? "Native PC-88 keyboard mode." : "Standard browser gamepad mode.")
              : isP2000
              ? (showNativeKeyboard ? "Native Philips P2000T keyboard mode." : "M2000 RetroPad keyboard mapping.")
              : showNativeKeyboard
              ? "Native keyboard and mouse mode for this computer core."
              : "The same verified browser layout is used by this system's primary and alternate cores."}
          </DialogDescription>
        </DialogHeader>

        <div className="flex gap-1 rounded-lg border border-white/10 bg-slate-950/65 p-1" role="tablist" aria-label="Controller help sections">
          {(["controls", "options"] as const).map((tab) => (
            <button key={tab} type="button" role="tab" aria-selected={panelTab === tab}
              onClick={() => setPanelTab(tab)}
              className={`flex-1 rounded-md px-3 py-2 text-xs font-bold uppercase tracking-wider ${panelTab === tab ? "bg-cyan-400/15 text-cyan-100" : "text-slate-400 hover:bg-white/5 hover:text-white"}`}>
              {tab === "controls" ? "Controls" : "More options"}
            </button>
          ))}
        </div>

        {panelTab === "controls" && <>

        {cdiStick && onCdiStickChange && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/10 bg-slate-950/45 px-3 py-2 text-xs">
            <div>
              <span className="block font-medium text-slate-100">CD-i pointer</span>
              <span className="text-[10px] text-slate-400">The D-pad always works.</span>
            </div>
            <div role="group" aria-label="CD-i pointer" className="flex gap-1">
              {(["left", "right", "off"] as const).map(stick => (
                <button key={stick} type="button" aria-pressed={cdiStick === stick}
                  onClick={() => onCdiStickChange(stick)}
                  className={`rounded px-2 py-1.5 text-[11px] font-semibold ${cdiStick === stick ? "bg-blue-500 text-white" : "bg-white/5 text-slate-300 hover:bg-white/10"}`}>
                  {stick === "left" ? "Left stick" : stick === "right" ? "Right stick" : "Off"}
                </button>
              ))}
            </div>
          </div>
        )}

        {inputModeAvailable && onInputModeChange && (
          <div className="flex items-center justify-between gap-3 rounded-lg border border-white/8 bg-slate-950/45 px-3 py-2 text-xs">
            <span>
              <span className="block font-medium text-slate-100">Input mode</span>
              <span className="mt-0.5 block text-[9px] text-slate-500">Restarts the player</span>
            </span>
            <div className="flex rounded-md border border-white/10 bg-black/30 p-0.5" aria-label="Player input mode">
              {(["raw", "retropad"] as const).map((mode) => <button key={mode} type="button" onClick={() => {
                if (mode === inputMode) return;
                const label = mode === "raw" ? "Keyboard" : "Gamepad";
                requestRestart({
                  title: `Switch to ${label}?`,
                  description: "Changing input mode restarts the emulator. Save a state first if you need to preserve your current position; unsaved progress will be lost.",
                  apply: () => onInputModeChange(mode),
                });
              }} className={`rounded px-2 py-1 text-[10px] font-semibold transition ${inputMode === mode ? "bg-blue-500 text-white" : "text-slate-400 hover:text-white"}`}>{mode === "raw" ? "Keyboard" : "Gamepad"}</button>)}
            </div>
          </div>
        )}

        {onRequestControlMapping && (
          <div className="flex items-center justify-between gap-3 rounded-lg border border-cyan-300/15 bg-cyan-400/[0.035] px-3 py-2 text-xs">
            <span>
              <span className="block font-medium text-slate-100">Button mapping</span>
              <span className="mt-0.5 block text-[9px] text-slate-500">Change EmulatorJS keyboard and controller bindings.</span>
            </span>
            <button
              type="button"
              onClick={onRequestControlMapping}
              className="rounded-md border border-cyan-300/25 bg-cyan-400/10 px-2.5 py-1.5 text-[10px] font-semibold text-cyan-100 transition-colors hover:bg-cyan-400/20"
            >
              Remap buttons
            </button>
          </div>
        )}

        {!inputModeAvailable && (
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            <div>
              <div className="mb-1.5 flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.12em] text-cyan-100"><Keyboard className="h-3.5 w-3.5" />Keyboard</div>
              <CompactKeyboardDiagram visual={controlProfile.visual} gameId={gameId} systemId={systemId} />
            </div>
            <div>
              <div className="mb-1.5 flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.12em] text-blue-100"><Gamepad2 className="h-3.5 w-3.5" />{FAMILY_LABELS[detectedFamily]} gamepad</div>
              <CompactGamepadDiagram family={detectedFamily} visual={controlProfile.visual} systemId={systemId} />
            </div>
          </div>
        )}

        {inputModeAvailable && inputMode === "raw" && (
          <div className="mt-2 rounded-lg border border-cyan-300/15 bg-cyan-400/[0.035] p-3">
            <div className="mb-2 text-[10px] font-semibold uppercase tracking-[0.12em] text-cyan-100">Laptop keyboard</div>
            <CompactKeyboardDiagram visual="computer" />
          </div>
        )}

        {inputModeAvailable && inputMode === "retropad" && (
          <div className="mt-2 rounded-lg border border-blue-300/15 bg-blue-400/[0.035] p-3">
            <div className="mb-2 text-[10px] font-semibold uppercase tracking-[0.12em] text-blue-100">{FAMILY_LABELS[detectedFamily]} gamepad</div>
            <CompactGamepadDiagram family={detectedFamily} visual={controlProfile.visual} systemId={systemId} />
          </div>
        )}

        {resolved.length > 0 && (
          <div className="relative flex flex-wrap items-center justify-between gap-2 rounded-lg border border-cyan-300/15 bg-cyan-400/[0.035] px-3 py-2 text-xs">
            <span className="font-medium text-slate-100">{resolved[0].profile.displayName} · EmuHub menu</span>
            <button type="button" aria-label="EmuHub menu shortcut" aria-haspopup="listbox" aria-expanded={shortcutPickerOpen}
              onClick={() => setShortcutPickerOpen((value) => !value)}
              className="rounded-md border border-white/15 bg-slate-900 px-2 py-1.5 text-xs text-white">
              {({ auto: "Home or Select + Start", home: "Home only", "select-start": "Select + Start only", custom: "Custom button", off: "Off" } as const)[readMenuShortcutPreference(resolved[0].gamepad.id).shortcut]} ▾
            </button>
            {shortcutPickerOpen && <div role="listbox" aria-label="EmuHub menu shortcut choices"
              className="absolute bottom-full right-2 z-20 mb-1 grid min-w-48 gap-0.5 rounded-lg border border-cyan-300/25 bg-slate-950 p-1.5 shadow-2xl">
              {([[
                "auto", "Home or Select + Start"], ["home", "Home only"], ["select-start", "Select + Start only"],
                ["custom", "Custom button"], ["off", "Off"],
              ] as [MenuShortcut, string][]).map(([shortcut, label]) => <button key={shortcut} type="button" role="option"
                data-emuhub-shortcut-option aria-selected={readMenuShortcutPreference(resolved[0].gamepad.id).shortcut === shortcut}
                onClick={() => {
                  setShortcutPickerOpen(false);
                  if (shortcut === "custom") setCapturingButtonFor(resolved[0].gamepad.id);
                  else {
                    writeMenuShortcutPreference(resolved[0].gamepad.id, { shortcut });
                    refreshShortcut((value) => value + 1);
                  }
                }} className="rounded px-2.5 py-2 text-left text-xs text-slate-100 hover:bg-cyan-400/10 aria-selected:bg-cyan-400/15">
                {label}
              </button>)}
            </div>}
          </div>
        )}
        <p className="text-[10px] leading-4 text-slate-400">D-pad moves · B chooses · A goes back. During a browser game, Home or Select + Start opens the EmuHub menu.</p>
        </>}

        {panelTab === "options" && <>

        {isVice && onViceFastLoadChange && (
          <div className="flex items-center justify-between gap-3 rounded-lg border border-white/8 bg-slate-950/45 px-3 py-2.5 text-xs">
            <span>
              <span className="block font-medium text-slate-100">Fast media loading</span>
              <span className="mt-0.5 block text-[10px] text-slate-500">Speeds up disk and tape startup when supported; changing it restarts the player.</span>
            </span>
            <button
              type="button"
              role="switch"
              aria-label="Fast media loading"
              aria-checked={viceFastLoadEnabled}
              onClick={() => requestRestart({
                title: "Change fast media loading?",
                description: "Changing media speed restarts the emulator. Save a state first if you need to preserve your current position; unsaved progress will be lost.",
                apply: () => onViceFastLoadChange(!viceFastLoadEnabled),
              })}
              className={`min-w-12 rounded-md border px-2.5 py-1.5 text-[10px] font-semibold transition-colors ${viceFastLoadEnabled ? "border-amber-300/35 bg-amber-400/10 text-amber-200" : "border-white/12 bg-black/25 text-slate-400"}`}
            >
              {viceFastLoadEnabled ? "On" : "Off"}
            </button>
          </div>
        )}

        {isArcadeSixButton && (
          <div className="rounded-lg border border-blue-300/15 bg-blue-400/[0.035] p-3">
            <div className="text-[10px] font-semibold uppercase tracking-[0.12em] text-blue-100">Arcade layout</div>
            <div className="mt-2 space-y-1.5">
              {ARCADE_CONTROL_ROWS.map((row) => (
                <div key={row.label} className="grid grid-cols-[4.25rem_1fr] gap-2 text-[10px] leading-4">
                  <span className="text-slate-500">{row.label}</span>
                  <span className="text-slate-200">{row.value}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {isC64 && onC64JoyportChange && (
          <label className="flex items-center justify-between gap-4 rounded-lg border border-white/8 bg-slate-950/45 px-3 py-2.5 text-xs">
            <span>
              <span className="block font-medium text-slate-100">Joystick port</span>
              <span className="mt-0.5 block text-[10px] text-slate-500">Port 2 is standard for most C64 games; switch to port 1 for exceptions.</span>
            </span>
            <select
              value={c64Joyport}
              onChange={(event) => {
                const nextPort = event.target.value as "1" | "2";
                if (nextPort === c64Joyport) return;
                requestRestart({
                  title: `Switch to joystick port ${nextPort}?`,
                  description: "Changing joystick ports restarts the emulator. Save a state first if you need to preserve your current position; unsaved progress will be lost.",
                  apply: () => onC64JoyportChange(nextPort),
                });
              }}
              className="rounded-md border border-white/12 bg-slate-950 px-2 py-1.5 text-xs text-slate-100 outline-none focus:border-blue-300/50"
              aria-label="C64 joystick port"
            >
              <option value="2">Port 2</option>
              <option value="1">Port 1</option>
            </select>
          </label>
        )}

        {isPlus4 && onPlus4JoyportChange && (
          <label className="flex items-center justify-between gap-4 rounded-lg border border-white/8 bg-slate-950/45 px-3 py-2.5 text-xs">
            <span>
              <span className="block font-medium text-slate-100">Joystick port</span>
              <span className="mt-0.5 block text-[10px] text-slate-500">Port 1 is the verified 007 control path; switch to port 2 for games that require it.</span>
            </span>
            <select
              value={plus4Joyport}
              onChange={(event) => {
                const nextPort = event.target.value as "1" | "2";
                if (nextPort === plus4Joyport) return;
                requestRestart({
                  title: `Switch to joystick port ${nextPort}?`,
                  description: "Changing joystick ports restarts the emulator. Save a state first if you need to preserve your current position; unsaved progress will be lost.",
                  apply: () => onPlus4JoyportChange(nextPort),
                });
              }}
              className="rounded-md border border-white/12 bg-slate-950 px-2 py-1.5 text-xs text-slate-100 outline-none focus:border-blue-300/50"
              aria-label="Plus/4 joystick port"
            >
              <option value="1">Port 1</option>
              <option value="2">Port 2</option>
            </select>
          </label>
        )}

        {isPc88 && inputMode === "raw" && onPc88DirectionModeChange && (
          <label className="flex items-center justify-between gap-4 rounded-lg border border-white/8 bg-slate-950/45 px-3 py-2.5 text-xs">
            <span>
              <span className="block font-medium text-slate-100">Directional keys</span>
              <span className="mt-0.5 block text-[10px] text-slate-500">Use laptop arrows or a physical numeric keypad.</span>
            </span>
            <select
              value={pc88DirectionMode}
              onChange={(event) => onPc88DirectionModeChange(event.target.value as "arrows" | "numpad")}
              className="rounded-md border border-white/12 bg-slate-950 px-2 py-1.5 text-xs text-slate-100 outline-none focus:border-cyan-300/50"
              aria-label="PC-88 directional keys"
            >
              <option value="arrows">Arrow keys</option>
              <option value="numpad">Numpad</option>
            </select>
          </label>
        )}

        {systemId === "quake2" && displayAspect && onDisplayAspectChange && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-white/8 bg-slate-950/45 px-3 py-2.5 text-xs">
            <label className="flex items-center gap-3">
              <span className="font-medium text-slate-100">Display</span>
              <select
                value={displayAspect}
                onChange={(event) => {
                  const nextAspect = event.target.value as "4:3" | "widescreen";
                  if (nextAspect === displayAspect) return;
                  requestRestart({
                    title: `Switch to ${nextAspect}?`,
                    description: "Changing the display mode restarts the emulator. Save a state first if you need to preserve your current position; unsaved progress will be lost.",
                    apply: () => onDisplayAspectChange(nextAspect),
                  });
                }}
                className="rounded-md border border-white/12 bg-slate-950 px-2 py-1.5 text-xs text-slate-100 outline-none focus:border-blue-300/50"
                aria-label="Quake II display aspect"
              >
                <option value="4:3">4:3</option>
                <option value="widescreen">Widescreen</option>
              </select>
            </label>
            {onRequestFullscreen && (
              <button type="button" onClick={onRequestFullscreen} className="rounded-md border border-white/12 px-2.5 py-1.5 text-slate-200 transition-colors hover:bg-white/5">
                Enter fullscreen
              </button>
            )}
          </div>
        )}

          {showNativeKeyboard && (
            <div className="mt-3 rounded-lg border border-cyan-300/15 bg-cyan-400/[0.045] p-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-cyan-100">
                {isC64 || isVic20 || isPlus4 || isC128 || isPc88 || isP2000 || isPet
                  ? <Keyboard className="h-4 w-4" aria-hidden="true" />
                  : <MousePointer2 className="h-4 w-4" aria-hidden="true" />}
                {isC64 || isVic20 || isPlus4 || isC128 || isPc88 || isP2000 || isPet ? "Click the playfield once, then use the keyboard" : "Click the playfield once to capture the mouse"}
              </div>
              <p className="mt-1 text-[10px] leading-4 text-slate-400">
                {isC64
                  ? `Keyboard events pass directly to VICE x64sc. Joystick port ${c64Joyport} is selected, and multi-disk games expose switching through Disk Control.`
                  : isVic20
                  ? "Keyboard events pass directly to VICE xVIC. Switch back to Joystick / Gamepad for cartridge movement and fire controls."
                  : isPlus4
                  ? `Keyboard events pass directly to VICE xPlus4. Joystick port ${plus4Joyport} is selected, and multi-media games expose switching through Disk Control.`
                  : isC128
                  ? "Keyboard events pass directly to VICE x128. Multi-disk games keep every disk in one ZIP and expose switching through Disk Control."
                  : isPet
                  ? (isPetBomber
                    ? "Bomber uses the 40-column PET keyboard. Laptop Up/Down are translated to the game's real [ / ] controls; the game has no left/right steering."
                    : "Keyboard events pass directly to VICE xPET. Multi-media games keep every image in one ZIP and expose switching through Disk Control.")
                  : isPc88
                  ? `Full keyboard input stays native. Directions currently use ${pc88DirectionMode === "arrows" ? "the laptop arrow keys" : "Numpad 8/2/4/6"}.`
                  : isP2000
                  ? "P2000T games are keyboard-driven. Arrow keys and Space cover the usual controls; some titles begin with an on-screen question or need F1 to start."
                  : keyboardGame === "quake2"
                  ? "Escape opens the game menu and releases mouse capture."
                  : "Escape releases mouse capture. C keeps TyrQuake's native move-down/swim-down action."}
              </p>
              <div className="mt-3 space-y-1.5">
                {keyboardRows.map((row) => (
                  <div key={row.label} className="grid grid-cols-[4.25rem_1fr] gap-2 text-[10px] leading-4">
                    <span className="text-slate-500">{row.label}</span>
                    <span className="text-slate-200">{row.value}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {showPc88Gamepad && (
            <div className="mt-3 rounded-lg border border-blue-300/15 bg-blue-400/[0.045] p-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-blue-100">
                <Gamepad2 className="h-4 w-4" aria-hidden="true" />
                Quasi88 standard gamepad mapping
              </div>
              <div className="mt-3 space-y-1.5">
                {PC88_GAMEPAD_ROWS.map((row) => (
                  <div key={row.label} className="grid grid-cols-[4.25rem_1fr] gap-2 text-[10px] leading-4">
                    <span className="text-slate-500">{row.label}</span>
                    <span className="text-slate-200">{row.value}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {showP2000Gamepad && (
            <div className="mt-3 rounded-lg border border-blue-300/15 bg-blue-400/[0.045] p-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-blue-100">
                <Gamepad2 className="h-4 w-4" aria-hidden="true" />
                M2000 standard gamepad mapping
              </div>
              <div className="mt-3 space-y-1.5">
                {P2000_GAMEPAD_ROWS.map((row) => (
                  <div key={row.label} className="grid grid-cols-[4.25rem_1fr] gap-2 text-[10px] leading-4">
                    <span className="text-slate-500">{row.label}</span>
                    <span className="text-slate-200">{row.value}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {showC128Gamepad && (
            <div className="mt-3 rounded-lg border border-blue-300/15 bg-blue-400/[0.045] p-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-blue-100">
                <Gamepad2 className="h-4 w-4" aria-hidden="true" />
                VICE x128 standard gamepad mapping
              </div>
              <div className="mt-3 space-y-1.5">
                {C128_GAMEPAD_ROWS.map((row) => (
                  <div key={row.label} className="grid grid-cols-[4.25rem_1fr] gap-2 text-[10px] leading-4">
                    <span className="text-slate-500">{row.label}</span>
                    <span className="text-slate-200">{row.value}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {showC64Gamepad && (
            <div className="mt-3 rounded-lg border border-blue-300/15 bg-blue-400/[0.045] p-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-blue-100">
                <Gamepad2 className="h-4 w-4" aria-hidden="true" />
                VICE x64sc joystick mapping · Port {c64Joyport}
              </div>
              <div className="mt-3 space-y-1.5">
                {C64_GAMEPAD_ROWS.map((row) => (
                  <div key={row.label} className="grid grid-cols-[4.25rem_1fr] gap-2 text-[10px] leading-4">
                    <span className="text-slate-500">{row.label}</span>
                    <span className="text-slate-200">{row.value}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {showVic20Gamepad && (
            <div className="mt-3 rounded-lg border border-blue-300/15 bg-blue-400/[0.045] p-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-blue-100">
                <Gamepad2 className="h-4 w-4" aria-hidden="true" />
                VICE xVIC joystick mapping
              </div>
              <div className="mt-3 space-y-1.5">
                {VIC20_GAMEPAD_ROWS.map((row) => (
                  <div key={row.label} className="grid grid-cols-[4.25rem_1fr] gap-2 text-[10px] leading-4">
                    <span className="text-slate-500">{row.label}</span>
                    <span className="text-slate-200">{row.value}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {showPlus4Gamepad && (
            <div className="mt-3 rounded-lg border border-blue-300/15 bg-blue-400/[0.045] p-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-blue-100">
                <Gamepad2 className="h-4 w-4" aria-hidden="true" />
                VICE xPlus4 joystick mapping · Port {plus4Joyport}
              </div>
              <div className="mt-3 space-y-1.5">
                {PLUS4_GAMEPAD_ROWS.map((row) => (
                  <div key={row.label} className="grid grid-cols-[4.25rem_1fr] gap-2 text-[10px] leading-4">
                    <span className="text-slate-500">{row.label}</span>
                    <span className="text-slate-200">{row.value}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {showPetGamepad && (
            <div className="mt-3 rounded-lg border border-blue-300/15 bg-blue-400/[0.045] p-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-blue-100">
                <Gamepad2 className="h-4 w-4" aria-hidden="true" />
                {isPetBomber ? "VICE xPET Bomber mapping" : "VICE xPET gamepad and virtual keyboard"}
              </div>
              <div className="mt-3 space-y-1.5">
                {(isPetBomber ? PET_BOMBER_GAMEPAD_ROWS : PET_GAMEPAD_ROWS).map((row) => (
                  <div key={row.label} className="grid grid-cols-[4.25rem_1fr] gap-2 text-[10px] leading-4">
                    <span className="text-slate-500">{row.label}</span>
                    <span className="text-slate-200">{row.value}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {showGenericComputerGamepad && (
            <div className="mt-3 rounded-lg border border-blue-300/15 bg-blue-400/[0.045] p-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-blue-100">
                <Gamepad2 className="h-4 w-4" aria-hidden="true" />
                Standard RetroPad mapping
              </div>
              <div className="mt-3 space-y-1.5">
                {GENERIC_COMPUTER_GAMEPAD_ROWS.map((row) => (
                  <div key={row.label} className="grid grid-cols-[5rem_minmax(0,1fr)] gap-3 text-[10px] leading-4">
                    <span className="text-slate-500">{row.label}</span>
                    <span className="text-slate-200">{row.value}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {resolved.length > 0 && <div className="mt-3 space-y-2">
            {resolved.map(({ gamepad, profile }) => (
              <div key={`${gamepad.index}:${gamepad.id}`} className="rounded-lg border border-white/8 bg-slate-950/45 p-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-slate-100">{profile.displayName}</p>
                  <span className={`rounded border px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide ${profile.family === "8bitdo" ? "border-blue-300/25 bg-blue-400/10 text-blue-100" : "border-white/10 bg-white/5 text-slate-300"}`}>
                    {FAMILY_LABELS[profile.family]}
                  </span>
                </div>
                <p className="mt-1 text-[10px] leading-4 text-slate-400">{profile.profileName} · {profile.compatibilityLabel}</p>
                {!profile.usesStandardTemplate && (
                  <p className="mt-1 text-[10px] leading-4 text-amber-100/75">This non-standard layout is browser/device dependent. Use the controller's host-native mode for exact positional mapping.</p>
                )}
                {profile.family === "8bitdo" && (
                  <p className="mt-1 text-[10px] leading-4 text-blue-100/75">{eightBitDoModeHint()}</p>
                )}
                <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-white/10 pt-2.5">
                  <label className="text-[10px] font-semibold text-slate-200" htmlFor={`menu-shortcut-${gamepad.index}`}>EmuHub menu</label>
                  <select
                    id={`menu-shortcut-${gamepad.index}`}
                    aria-label={`Menu shortcut for ${profile.displayName}`}
                    className="rounded-md border border-white/15 bg-slate-900 px-2 py-1 text-[10px] text-white"
                    value={readMenuShortcutPreference(gamepad.id).shortcut}
                    onChange={(event) => {
                      const shortcut = event.target.value as MenuShortcut;
                      if (shortcut === 'custom') {
                        setCapturingButtonFor(gamepad.id);
                        return;
                      }
                      writeMenuShortcutPreference(gamepad.id, { shortcut });
                      refreshShortcut((value) => value + 1);
                    }}
                  >
                    <option value="auto">Home or Select + Start</option>
                    <option value="home">Home / Guide only</option>
                    <option value="select-start">Select + Start only</option>
                    <option value="custom">Custom button</option>
                    <option value="off">Off</option>
                  </select>
                  <button type="button" className="rounded-md border border-white/15 px-2 py-1 text-[10px] text-slate-200 hover:bg-white/10" onClick={() => setCapturingButtonFor(gamepad.id)}>
                    {capturingButtonFor === gamepad.id ? 'Release, then press a button…' : 'Record button'}
                  </button>
                  {readMenuShortcutPreference(gamepad.id).shortcut === 'custom' && (
                    <span className="text-[10px] text-slate-400">Button {readMenuShortcutPreference(gamepad.id).customButton ?? 'not set'}</span>
                  )}
                </div>
              </div>
            ))}
          </div>}

          <div className="mt-3 border-t border-white/8 pt-3">
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-300">Gamepad positions</h3>
              <span className="text-[9px] text-slate-500">Browser standard</span>
            </div>
            <div className="mt-2 space-y-1.5">
              {TEMPLATE_ROWS.map((row) => (
                <div key={row.label} className="grid grid-cols-[4.5rem_1fr] gap-2 text-[10px] leading-4">
                  <span className="text-slate-500">{row.label}</span>
                  <span className="text-slate-300">
                    {row.entries.map((entry) => `${entry.position}: ${entry.commonLabel}`).join(" · ")}
                  </span>
                </div>
              ))}
              <div className="grid grid-cols-[4.5rem_1fr] gap-2 text-[10px] leading-4">
                <span className="text-slate-500">Sticks</span>
                <span className="text-slate-300">Left stick moves · right stick controls camera when the core supports it</span>
              </div>
            </div>
          </div>

          {resolved.length > 0 && <p className="mt-3 rounded-lg border border-white/8 bg-white/[0.025] px-2.5 py-2 text-[10px] leading-4 text-slate-400">
            On the wheel, B chooses, A goes back, and Select opens Search. During browser games, Home/Guide or Select + Start opens the EmuHub menu; you can change that shortcut per controller above. Browsers sometimes reserve Home, so Select + Start or a recorded button can be used instead. Start alone remains the game’s Start button.
          </p>}
        {!resolved.length && (
          <p className="mt-3 rounded-lg border border-white/8 bg-white/[0.025] px-2.5 py-2 text-[10px] leading-4 text-slate-400">
            No browser gamepad is connected. Keyboard input remains available; connect a controller and reopen this panel to see its detected profile.
          </p>
        )}
        {inputModeAvailable && (
          <p className="mt-3 text-[10px] leading-4 text-slate-500">
            Escape stays with computer games and releases browser mouse capture. Use Shift + Escape to leave EmuHub, or the Exit control once the pointer is free.
          </p>
        )}
        </>}
      </DialogContent>
    </Dialog>
    <AlertDialog open={Boolean(pendingRestart)} onOpenChange={(nextOpen) => { if (!nextOpen) setPendingRestart(null); }}>
      <AlertDialogContent className="border-white/12 bg-[#07101f] text-slate-100">
        <AlertDialogHeader>
          <AlertDialogTitle>{pendingRestart?.title || "Restart the emulator?"}</AlertDialogTitle>
          <AlertDialogDescription className="text-slate-400">
            {pendingRestart?.description}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel className="border-white/12 bg-transparent text-slate-200 hover:bg-white/5 hover:text-white">Keep playing</AlertDialogCancel>
          <AlertDialogAction
            className="bg-amber-400 text-slate-950 hover:bg-amber-300"
            onClick={() => {
              const apply = pendingRestart?.apply;
              setPendingRestart(null);
              onOpenChange(false);
              apply?.();
            }}
          >
            Restart and apply
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
    </>
  );
}
