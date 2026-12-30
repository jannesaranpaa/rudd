import { readFileSync } from "node:fs";

import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import {
  applyTheme,
  getThemePreference,
  initTheme,
  resolveTheme,
  setThemePreference,
  THEME_BACKGROUND,
  THEME_STORAGE_KEY,
  useTheme,
  type ThemePreference,
} from "./theme";

/** A controllable `prefers-color-scheme: dark` media query (jsdom has none). */
function mockSystemDark(initial: boolean) {
  const listeners = new Set<() => void>();
  const media = {
    matches: initial,
    addEventListener: (_: string, l: () => void) => listeners.add(l),
    removeEventListener: (_: string, l: () => void) => listeners.delete(l),
  };
  vi.stubGlobal("matchMedia", () => media);
  window.matchMedia = (() => media) as unknown as typeof window.matchMedia;
  return {
    set(dark: boolean) {
      media.matches = dark;
      for (const l of listeners) l();
    },
  };
}

const themeColor = () =>
  document.querySelector('meta[name="theme-color"]')?.getAttribute("content");

beforeEach(() => {
  localStorage.clear();
  delete document.documentElement.dataset.theme;
  document.head.innerHTML = "";
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("resolveTheme", () => {
  test.each([
    ["system", false, "light"],
    ["system", true, "dark"],
    ["light", true, "light"],
    ["dark", false, "dark"],
  ] as const)("%s with OS dark=%s → %s", (preference, osDark, expected) => {
    expect(resolveTheme(preference, osDark)).toBe(expected);
  });
});

describe("preference", () => {
  test("defaults to system and ignores junk", () => {
    expect(getThemePreference()).toBe("system");
    localStorage.setItem(THEME_STORAGE_KEY, "purple");
    expect(getThemePreference()).toBe("system");
  });

  test("falls back to system when storage is blocked", () => {
    const blocked = {
      getItem: () => {
        throw new Error("SecurityError");
      },
    } as unknown as Storage;
    expect(getThemePreference(blocked)).toBe("system");
  });

  test("setThemePreference saves, applies, and system clears the saved value", () => {
    mockSystemDark(false);
    setThemePreference("dark");
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe("dark");
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(themeColor()).toBe(THEME_BACKGROUND.dark);

    setThemePreference("system");
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBeNull();
    expect(document.documentElement.dataset.theme).toBe("light");
  });
});

describe("following the OS", () => {
  test("on system, OS changes switch the theme and re-render subscribers", () => {
    const os = mockSystemDark(false);
    const stop = initTheme();
    const { result } = renderHook(() => useTheme());
    expect(result.current).toEqual({ preference: "system", theme: "light" });

    act(() => {
      os.set(true);
    });
    expect(result.current.theme).toBe("dark");
    expect(document.documentElement.dataset.theme).toBe("dark");
    stop();
  });

  test("an explicit choice ignores OS changes", () => {
    const os = mockSystemDark(false);
    const stop = initTheme();
    setThemePreference("light");
    os.set(true);
    expect(document.documentElement.dataset.theme).toBe("light");
    stop();
  });
});

describe("the no-flash script in index.html", () => {
  const html = readFileSync("index.html", "utf8");
  const script = /<script>([\s\S]*?)<\/script>/.exec(html)?.[1] ?? "";

  /** Runs the inline script against a fresh document, like a page load. */
  function runInlineScript() {
    document.head.innerHTML = '<meta name="theme-color" content="#f9ede6" />';
    delete document.documentElement.dataset.theme;
    // Running the real inline script is the point of this test.
    // eslint-disable-next-line @typescript-eslint/no-implied-eval
    const run = new Function(script) as () => void;
    run();
    return { theme: document.documentElement.dataset.theme, color: themeColor() };
  }

  test.each([
    [undefined, false],
    [undefined, true],
    ["light", true],
    ["dark", false],
    ["junk", true],
  ] as const)("saved=%s, OS dark=%s matches the app's logic", (saved, osDark) => {
    mockSystemDark(osDark);
    if (saved) localStorage.setItem(THEME_STORAGE_KEY, saved);
    const fromScript = runInlineScript();

    const expected = resolveTheme(getThemePreference() satisfies ThemePreference, osDark);
    document.head.innerHTML = "";
    applyTheme(expected);
    expect(fromScript).toEqual({ theme: expected, color: themeColor() });
  });
});
