// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ControllerSupportPanel } from "@/components/player/ControllerSupportPanel";

function stubGamepads(gamepads: Array<Record<string, unknown>>) {
  Object.defineProperty(navigator, "getGamepads", {
    configurable: true,
    value: vi.fn(() => gamepads),
  });
}

function openMoreOptions() {
  fireEvent.click(screen.getByRole("tab", { name: "More options" }));
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  Object.defineProperty(navigator, "getGamepads", {
    configurable: true,
    value: undefined,
  });
});

describe("ControllerSupportPanel", () => {
  it("offers CD-i stick choices without a restart", () => {
    stubGamepads([]);
    const change = vi.fn();
    render(<ControllerSupportPanel systemId="cdi" coreId="same_cdi" open cdiStick="left" onCdiStickChange={change} />);
    expect(screen.getByRole("button", { name: "Left stick" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: "Right stick" }));
    fireEvent.click(screen.getByRole("button", { name: "Off" }));
    expect(change.mock.calls).toEqual([["right"], ["off"]]);
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("reuses the labeled Help controller artwork for Virtual Boy", () => {
    stubGamepads([]);

    render(<ControllerSupportPanel systemId="vb" open />);
    expect(screen.queryByRole("group", { name: "CD-i pointer" })).toBeNull();

    const diagram = screen.getByRole("img", { name: /8BitDo SN30 Pro button positions/ });
    expect(diagram).toBeVisible();
    expect(diagram.querySelector("image")).toHaveAttribute("href", "/help-pad-sn30.webp");
    expect(screen.getByText("Right D-pad: L2 / R2 / L3 / R3")).toBeVisible();
    expect(screen.getByText(/saved remap can change them/)).toBeVisible();
  });

  it("shows the verified Wolfenstein keys instead of generic WASD and Space", () => {
    stubGamepads([]);

    render(<ControllerSupportPanel systemId="wolf3d" inputMode="raw" open />);

    expect(screen.getByRole("dialog", { name: "Wolfenstein 3D controls" })).toBeInTheDocument();
    expect(screen.getByText("Control")).toBeInTheDocument();
    expect(screen.getByText("Fire")).toBeInTheDocument();
    expect(screen.getByText("Arrows")).toBeInTheDocument();
    expect(screen.queryByText("W A S D")).not.toBeInTheDocument();
    expect(screen.queryByText("Space")).not.toBeInTheDocument();
  });

  it("shows Quake keyboard and mouse controls without requiring a connected gamepad", () => {
    stubGamepads([]);

    render(<ControllerSupportPanel systemId="quake" inputMode="raw" open />);

    openMoreOptions();

    expect(screen.getByRole("dialog", { name: "Quake controls" })).toBeInTheDocument();
    expect(screen.getByText("Left click or Left/Right Ctrl")).toBeInTheDocument();
    expect(screen.getByText("Mouse · PgUp/PgDn · X/Z aliases")).toBeInTheDocument();
    expect(screen.getByText(/C keeps TyrQuake's native move-down/)).toBeInTheDocument();
    expect(screen.getByText("Left/Right Shift")).toBeInTheDocument();
    expect(screen.queryByText("C or Home")).not.toBeInTheDocument();
  });

  it("shows native PC-8801 keyboard controls by default", () => {
    stubGamepads([]);

    render(<ControllerSupportPanel systemId="pc88" inputMode="raw" pc88DirectionMode="arrows" onPc88DirectionModeChange={vi.fn()} open />);

    openMoreOptions();

    expect(screen.getByRole("dialog", { name: "PC-8801 controls" })).toBeInTheDocument();
    expect(screen.getByText("Full PC-88 keyboard · letters, numbers, Space, Enter")).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "PC-88 directional keys" })).toHaveValue("arrows");
    expect(screen.getByText(/directions currently use the laptop arrow keys/i)).toBeInTheDocument();
    expect(screen.getByText("Option + Left/Right")).toBeInTheDocument();
  });

  it("shows the exact Quasi88 gamepad mapping when Gamepad is selected", () => {
    stubGamepads([]);

    render(<ControllerSupportPanel systemId="pc88" inputMode="retropad" open />);

    openMoreOptions();

    expect(screen.getByRole("dialog", { name: "PC-8801 controls" })).toBeInTheDocument();
    expect(screen.getByText("Standard directional movement")).toBeInTheDocument();
    expect(screen.getByText("Hold + D-pad Left/Right to cycle Drive 1 / 2")).toBeInTheDocument();
  });

  it("shows the native P2000T keyboard controls", () => {
    stubGamepads([]);

    render(<ControllerSupportPanel systemId="p2000" inputMode="raw" open />);

    openMoreOptions();

    expect(screen.getByRole("dialog", { name: "Philips P2000T controls" })).toBeInTheDocument();
    expect(screen.getByText("Full Philips P2000T keyboard passthrough")).toBeInTheDocument();
    expect(screen.getByText("F1")).toBeInTheDocument();
    expect(screen.getByText("F2")).toBeInTheDocument();
    expect(screen.getByText("F3")).toBeInTheDocument();
    expect(screen.getByText(/some titles begin with an on-screen question/i)).toBeInTheDocument();
  });

  it("shows the M2000 gamepad keyboard mapping", () => {
    stubGamepads([]);

    render(<ControllerSupportPanel systemId="p2000" inputMode="retropad" open />);

    openMoreOptions();

    expect(screen.getByRole("dialog", { name: "Philips P2000T controls" })).toBeInTheDocument();
    expect(screen.getByText("M2000 standard gamepad mapping")).toBeInTheDocument();
    expect(screen.getByText("Hold to open the on-screen key selector")).toBeInTheDocument();
  });

  it("shows native Commodore 128 keyboard and disk controls", () => {
    stubGamepads([]);

    render(<ControllerSupportPanel systemId="c128" inputMode="raw" open />);

    openMoreOptions();

    expect(screen.getByRole("dialog", { name: "Commodore 128 controls" })).toBeInTheDocument();
    expect(screen.getByText("Full Commodore 128 keyboard passthrough")).toBeInTheDocument();
    expect(screen.getByText("F7 toggles VIC-II / VDC display")).toBeInTheDocument();
    expect(screen.getByText("Right Control switches joystick ports")).toBeInTheDocument();
    expect(screen.getByText("Use the player toolbar Disk Control")).toBeInTheDocument();
  });

  it("shows the VICE x128 gamepad mapping", () => {
    stubGamepads([]);

    render(<ControllerSupportPanel systemId="c128" inputMode="retropad" open />);

    openMoreOptions();

    expect(screen.getByRole("dialog", { name: "Commodore 128 controls" })).toBeInTheDocument();
    expect(screen.getByText("VICE x128 standard gamepad mapping")).toBeInTheDocument();
    expect(screen.getByText("RUN/STOP / RETURN")).toBeInTheDocument();
    expect(screen.getByText("Toggle virtual keyboard")).toBeInTheDocument();
  });

  it("shows the C64 joystick-first mapping and explicit port selector", () => {
    stubGamepads([]);
    const onPortChange = vi.fn();
    const onFastLoadChange = vi.fn();
    const onInputModeChange = vi.fn();
    const onRequestControlMapping = vi.fn();

    render(
      <ControllerSupportPanel
        systemId="c64"
        inputMode="retropad"
        inputModeAvailable
        onInputModeChange={onInputModeChange}
        onRequestControlMapping={onRequestControlMapping}
        c64Joyport="2"
        onC64JoyportChange={onPortChange}
        viceFastLoadEnabled
        onViceFastLoadChange={onFastLoadChange}
        open
      />,
    );

    expect(screen.getByRole("dialog", { name: "Commodore 64 controls" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Gamepad" })).toHaveClass("bg-blue-500");
    fireEvent.click(screen.getByRole("button", { name: "Remap buttons" }));
    expect(onRequestControlMapping).toHaveBeenCalledOnce();
    openMoreOptions();
    expect(screen.getByRole("combobox", { name: "C64 joystick port" })).toHaveValue("2");
    expect(screen.getByText("VICE x64sc joystick mapping · Port 2")).toBeInTheDocument();
    expect(screen.getByText("Gamepad D-pad or keyboard arrow keys")).toBeInTheDocument();
    expect(screen.getByText("Gamepad B or keyboard X")).toBeInTheDocument();
    const fastLoadSwitch = screen.getByRole("switch", { name: "Fast media loading" });
    expect(fastLoadSwitch).toHaveAttribute("aria-checked", "true");
    fireEvent.click(fastLoadSwitch);
    expect(onFastLoadChange).not.toHaveBeenCalled();
    expect(screen.getByRole("alertdialog", { name: "Change fast media loading?" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Restart and apply" }));
    expect(onFastLoadChange).toHaveBeenCalledWith(false);

    fireEvent.click(screen.getByRole("tab", { name: "Controls" }));
    fireEvent.click(screen.getByRole("button", { name: "Keyboard" }));
    expect(onInputModeChange).not.toHaveBeenCalled();
    expect(screen.getByRole("alertdialog", { name: "Switch to Keyboard?" })).toHaveTextContent("unsaved progress will be lost");
    fireEvent.click(screen.getByRole("button", { name: "Restart and apply" }));
    expect(onInputModeChange).toHaveBeenCalledWith("raw");
  });

  it("shows the Plus/4 007 mapping and verified port-1 selector", () => {
    stubGamepads([]);

    render(
      <ControllerSupportPanel
        systemId="plus4"
        gameId="007"
        inputMode="retropad"
        inputModeAvailable
        onInputModeChange={vi.fn()}
        plus4Joyport="1"
        onPlus4JoyportChange={vi.fn()}
        open
      />,
    );

    expect(screen.getByRole("dialog", { name: "Commodore Plus/4 controls" })).toBeInTheDocument();
    openMoreOptions();
    expect(screen.getByRole("combobox", { name: "Plus/4 joystick port" })).toHaveValue("1");
    expect(screen.getByText("VICE xPlus4 joystick mapping · Port 1")).toBeInTheDocument();
    expect(screen.getByText(/Port 1 is the verified 007 control path/)).toBeInTheDocument();
    expect(screen.getByText("Gamepad D-pad or keyboard arrow keys")).toBeInTheDocument();
  });

  it("shows VIC-20 native keyboard and joystick mappings", () => {
    stubGamepads([]);

    const { rerender } = render(
      <ControllerSupportPanel
        systemId="vic20"
        inputMode="raw"
        inputModeAvailable
        onInputModeChange={vi.fn()}
        open
      />,
    );

    expect(screen.getByRole("dialog", { name: "Commodore VIC-20 controls" })).toBeInTheDocument();
    openMoreOptions();
    expect(screen.getByText("Full Commodore VIC-20 keyboard passthrough")).toBeInTheDocument();

    rerender(
      <ControllerSupportPanel
        systemId="vic20"
        inputMode="retropad"
        inputModeAvailable
        onInputModeChange={vi.fn()}
        open
      />,
    );

    expect(screen.getByText("VICE xVIC joystick mapping")).toBeInTheDocument();
    expect(screen.getByText("Gamepad D-pad or keyboard arrow keys")).toBeInTheDocument();
    expect(screen.getByText("Gamepad B or keyboard X")).toBeInTheDocument();
  });

  it("shows PET Bomber's exact keyboard controls and automatic horizontal movement", () => {
    stubGamepads([]);

    render(<ControllerSupportPanel systemId="pet" gameId="bomber" inputMode="raw" open />);

    openMoreOptions();

    expect(screen.getByRole("dialog", { name: "Commodore PET controls" })).toBeInTheDocument();
    expect(screen.getByText("Full Commodore PET keyboard passthrough")).toBeInTheDocument();
    expect(screen.getByText("Arrow Up (PET [ key)")).toBeInTheDocument();
    expect(screen.getByText("Arrow Down (PET ] key)")).toBeInTheDocument();
    expect(screen.getByText("Bomber flies horizontally automatically")).toBeInTheDocument();
  });

  it("shows PET Bomber's keyboard-backed gamepad mapping", () => {
    stubGamepads([]);

    render(<ControllerSupportPanel systemId="pet" gameId="bomber" inputMode="retropad" open />);

    openMoreOptions();

    expect(screen.getByRole("dialog", { name: "Commodore PET controls" })).toBeInTheDocument();
    expect(screen.getByText("VICE xPET Bomber mapping")).toBeInTheDocument();
    expect(screen.getByText("B (Space) or Y (0)")).toBeInTheDocument();
    expect(screen.getByText("Select opens the VICE virtual keyboard")).toBeInTheDocument();
  });

  it("lists a vendor-id-only device as 8BitDo and explains the safe fallback contract", () => {
    stubGamepads([{
      id: "Wireless Controller (STANDARD GAMEPAD Vendor: 2DC8 Product: 3106)",
      index: 0,
      mapping: "standard",
      connected: true,
      buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })),
      axes: [0, 0, 0, 0],
    }]);

    render(<ControllerSupportPanel open />);

    expect(screen.getByRole("dialog", { name: "EmuHub controls" })).toBeInTheDocument();
    openMoreOptions();
    expect(screen.getAllByText("8BitDo Controller").length).toBeGreaterThan(0);
    expect(screen.getByText("8BitDo · Standard layout · Standard Gamepad API")).toBeInTheDocument();
    expect(screen.getByText(/Home\/Guide or Select \+ Start opens the EmuHub menu/)).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: /Menu shortcut for 8BitDo Controller/ })).toHaveValue('auto');
    expect(screen.getByText(/B chooses, A goes back, and Select opens Search/)).toBeInTheDocument();
  });

  it("keeps a non-standard 8BitDo pad on the existing device mapping", () => {
    stubGamepads([{
      id: "8BitDo SN30 Pro (DInput)",
      index: 1,
      mapping: "",
      connected: true,
      buttons: Array.from({ length: 16 }, () => ({ pressed: false, value: 0 })),
      axes: [0, 0],
    }]);

    render(<ControllerSupportPanel open />);

    openMoreOptions();
    expect(screen.getByText("8BitDo · Existing device mapping · DInput / browser mapping")).toBeInTheDocument();
    expect(screen.getByText(/host-native mode for exact positional mapping/)).toBeInTheDocument();
  });

  it("omits zero-button Windows USB devices from the controller list", () => {
    stubGamepads([
      {
        id: "CP1500AVRLCDa (Vendor: 0764 Product: 0501)",
        index: 1,
        mapping: "",
        connected: true,
        buttons: [],
        axes: [0, 0, 0, 0, 0],
      },
      {
        id: "Bluetooth Wireless Controller (Vendor: 2dc8 Product: 6101)",
        index: 0,
        mapping: "",
        connected: true,
        buttons: Array.from({ length: 16 }, () => ({ pressed: false, value: 0 })),
        axes: Array.from({ length: 10 }, () => 0),
      },
    ]);

    render(<ControllerSupportPanel open />);

    expect(screen.queryByText(/CP1500AVRLCDa/)).not.toBeInTheDocument();
    openMoreOptions();
    expect(screen.getByText("8BitDo Controller")).toBeInTheDocument();
  });

  it.each([
    ["DualSense Wireless Controller", "PlayStation DualSense", "PlayStation"],
    ["Xbox Series Controller", "Xbox Series Controller", "Xbox"],
  ])("labels supported modern controller families: %s", (id, displayName, familyLabel) => {
    stubGamepads([{
      id,
      index: 0,
      mapping: "standard",
      connected: true,
      buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })),
      axes: [0, 0, 0, 0],
    }]);
    render(<ControllerSupportPanel open />);
    openMoreOptions();
    expect(screen.getByText(familyLabel)).toBeInTheDocument();
  });

  it("switches the side-by-side Controls tabs with gamepad Right and Left", () => {
    vi.useFakeTimers();
    try {
      const buttons = Array.from({ length: 17 }, () => ({ pressed: false, value: 0 }));
      stubGamepads([{
        id: "Xbox Series Controller",
        index: 0,
        mapping: "standard",
        connected: true,
        buttons,
        axes: [0, 0, 0, 0],
      }]);
      render(<ControllerSupportPanel open />);
      expect(screen.getByRole("tab", { name: "Controls" })).toHaveAttribute("aria-selected", "true");
      buttons[15].pressed = true;
      act(() => vi.advanceTimersByTime(64));
      expect(screen.getByRole("tab", { name: "More options" })).toHaveAttribute("aria-selected", "true");
      buttons[15].pressed = false;
      buttons[14].pressed = true;
      act(() => vi.advanceTimersByTime(64));
      expect(screen.getByRole("tab", { name: "Controls" })).toHaveAttribute("aria-selected", "true");
    } finally {
      vi.useRealTimers();
    }
  });

  it("opens and changes the compact menu shortcut picker with the gamepad", () => {
    vi.useFakeTimers();
    try {
      const realRects = HTMLElement.prototype.getClientRects;
      vi.spyOn(HTMLElement.prototype, "getClientRects").mockImplementation(function () {
        const rects = realRects.call(this);
        return rects.length ? rects : { length: 1 } as DOMRectList;
      });
      const buttons = Array.from({ length: 17 }, () => ({ pressed: false, value: 0 }));
      stubGamepads([{
        id: "8BitDo SN30 Pro",
        index: 0,
        mapping: "standard",
        connected: true,
        buttons,
        axes: [0, 0, 0, 0],
      }]);
      render(<ControllerSupportPanel open />);
      const picker = screen.getByRole("button", { name: "EmuHub menu shortcut" });
      picker.focus();
      act(() => vi.advanceTimersByTime(64));
      buttons[0].pressed = true;
      act(() => vi.advanceTimersByTime(64));
      expect(screen.getByRole("listbox", { name: "EmuHub menu shortcut choices" })).toBeInTheDocument();
      buttons[0].pressed = false;
      act(() => vi.advanceTimersByTime(64));
      buttons[13].pressed = true;
      act(() => vi.advanceTimersByTime(64));
      expect(screen.getByRole("option", { name: "Home only" })).toHaveAttribute("data-emuhub-gamepad-focus", "true");
      buttons[13].pressed = false;
      act(() => vi.advanceTimersByTime(64));
      buttons[0].pressed = true;
      act(() => vi.advanceTimersByTime(64));
      expect(screen.queryByRole("listbox", { name: "EmuHub menu shortcut choices" })).not.toBeInTheDocument();
      expect(picker).toHaveTextContent("Home only");
    } finally {
      vi.useRealTimers();
    }
  });
});
