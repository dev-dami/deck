import { describe, expect, test } from "vitest";
import { terminalTheme } from "./Terminal";

describe("terminalTheme", () => {
  test("derives cursor and selectionBackground from computed theme CSS variables", () => {
    const vars: Record<string, string> = {
      "--background": "#151413",
      "--foreground": "#eae6df",
      "--primary": "#d9a441",
      "--ring": "rgba(217, 164, 65, 0.4)",
    };
    const theme = terminalTheme((name) => vars[name] ?? "", false);
    expect(theme.background).toBe("#151413");
    expect(theme.foreground).toBe("#eae6df");
    expect(theme.cursor).toBe("#d9a441");
    expect(theme.selectionBackground).toBe("rgba(217, 164, 65, 0.4)");
  });

  test("derives translucent rgba selectionBackground from hex --primary when --ring is absent", () => {
    const vars: Record<string, string> = {
      "--background": "#ffffff",
      "--foreground": "#1c1c1e",
      "--primary": "#007aff",
    };
    const theme = terminalTheme((name) => vars[name] ?? "", true);
    expect(theme.cursor).toBe("#007aff");
    expect(theme.selectionBackground).toBe("rgba(0, 122, 255, 0.2)");
  });

  test("falls back safely in dark and light mode when CSS variables are unavailable", () => {
    const dark = terminalTheme(() => "", false);
    const light = terminalTheme(() => "", true);
    expect(dark.background).toBe("#0a0a0a");
    expect(dark.foreground).toBe("#ededed");
    expect(dark.cursor).toBe("#b4cbff");
    expect(dark.selectionBackground).toBe("rgba(180, 203, 255, 0.25)");
    expect(light.background).toBe("#fcfcfc");
    expect(light.foreground).toBe("#27272a");
    expect(light.cursor).toBe("#26384e");
    expect(light.selectionBackground).toBe("rgba(37, 63, 99, 0.2)");
  });
});
