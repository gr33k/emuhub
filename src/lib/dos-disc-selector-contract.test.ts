import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const hostSource = readFileSync(resolve(process.cwd(), "src", "pages", "EmulatorPlayer.tsx"), "utf8");

describe("DOS disc selector HUD contract", () => {
  it("stays as a compact top-right overlay without reserving canvas space", () => {
    expect(hostSource).toContain('data-testid="dos-runtime-disc-control"');
    expect(hostSource).toContain("pointer-events-none absolute right-3 top-3");
    expect(hostSource).toContain('data-testid="dos-startup-disc-control"');
    expect(hostSource).toContain("absolute right-3 top-3");
  });

  it("keeps native Windows options readable and preserves restart choices", () => {
    expect(hostSource).toContain('style={{ colorScheme: "dark" }}');
    expect(hostSource).toContain('className="bg-slate-950 text-white"');
    expect(hostSource).toContain("Not now");
    expect(hostSource).toContain("Restart core now");
    expect(hostSource).toContain("Switch now");
  });
});
