import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { RetroParadiseBrand } from "./RetroParadiseBrand";
import EmuHubLoadingScreen from "./EmuHubLoadingScreen";
import { ADMIN_RETRO_PHRASES, PLAYER_RETRO_PHRASES } from "@/lib/retroPhrases";

const original = Object.getOwnPropertyDescriptor(document, "fonts");
afterEach(() => {
  cleanup();
  if (original) Object.defineProperty(document, "fonts", original);
  else Reflect.deleteProperty(document, "fonts");
});

it("keeps the logo visible without painting a fallback slogan on cold login", async () => {
  let release!: (faces: FontFace[]) => void;
  const load = vi.fn(() => new Promise<FontFace[]>(resolve => { release = resolve; }));
  Object.defineProperty(document, "fonts", { configurable: true, value: { load } });
  const phrase = ADMIN_RETRO_PHRASES[0];
  render(<RetroParadiseBrand phrase={phrase} />);
  expect(screen.getByAltText("EmuHub")).toBeVisible();
  expect(screen.getByText(phrase)).not.toBeVisible();
  expect(load).toHaveBeenCalledWith('400 14px "Press Start 2P"', phrase);
  await act(async () => release([{} as FontFace]));
  expect(screen.getByText(phrase)).toBeVisible();
});

it("uses the same pixel caption for Web loading, without blocking on missing fonts", async () => {
  const load = vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce([]).mockResolvedValue([{}]);
  Object.defineProperty(document, "fonts", { configurable: true, value: { load } });
  for (const visible of [false, false, true]) {
    await act(async () => { render(<EmuHubLoadingScreen />); });
    expect(screen.getByRole("status")).toBeVisible();
    const caption = screen.getByRole("status").querySelector(".retro-paradise-caption")!;
    expect([...ADMIN_RETRO_PHRASES, ...PLAYER_RETRO_PHRASES]).toContain(caption.textContent);
    if (visible) expect(caption).toBeVisible();
    else expect(caption).not.toBeVisible();
    cleanup();
  }
});
