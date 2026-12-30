import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import {
  getInstallState,
  initInstall,
  promptInstall,
  resetInstallForTests,
  useInstall,
} from "./install";

/** A fake window: display mode, user agent and event dispatch. */
function fakeWindow({ standalone = false, userAgent = "Mozilla/5.0 (Linux; Android 14)" } = {}) {
  const target = new EventTarget();
  return Object.assign(target, {
    matchMedia: () => ({ matches: standalone }),
    navigator: { userAgent, maxTouchPoints: 0 },
  }) as unknown as Window;
}

/** A `beforeinstallprompt` event whose dialog answers `outcome`. */
function installPrompt(outcome: "accepted" | "dismissed") {
  const event = new Event("beforeinstallprompt", { cancelable: true });
  return Object.assign(event, {
    prompt: vi.fn(() => Promise.resolve()),
    userChoice: Promise.resolve({ outcome }),
  });
}

let stop: () => void = () => undefined;
beforeEach(() => {
  resetInstallForTests();
});
afterEach(() => {
  stop();
});

describe("Chromium install prompt", () => {
  test("is captured (suppressing the browser banner) and offered", () => {
    const win = fakeWindow();
    stop = initInstall(win);
    expect(getInstallState(win).method).toBe("none");

    const event = installPrompt("accepted");
    win.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    expect(getInstallState(win)).toEqual({ method: "prompt", installed: false });
  });

  test("shows the native dialog once and reports the choice", async () => {
    const win = fakeWindow();
    stop = initInstall(win);
    const event = installPrompt("accepted");
    win.dispatchEvent(event);

    await expect(promptInstall()).resolves.toBe(true);
    expect(event.prompt).toHaveBeenCalledOnce();
    expect(getInstallState(win).method).toBe("none");
    await expect(promptInstall()).resolves.toBe(false);
  });

  test("a dismissed dialog reports false", async () => {
    const win = fakeWindow();
    stop = initInstall(win);
    win.dispatchEvent(installPrompt("dismissed"));
    await expect(promptInstall()).resolves.toBe(false);
  });

  test("after installing, nothing is offered", () => {
    const win = fakeWindow();
    stop = initInstall(win);
    win.dispatchEvent(installPrompt("accepted"));
    win.dispatchEvent(new Event("appinstalled"));
    expect(getInstallState(win)).toEqual({ method: "none", installed: true });
  });
});

describe("other platforms", () => {
  test("iOS Safari gets share-sheet instructions", () => {
    const win = fakeWindow({
      userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Safari/604.1",
    });
    expect(getInstallState(win).method).toBe("ios-instructions");
  });

  test("other iOS browsers can't install, so nothing is offered", () => {
    const win = fakeWindow({ userAgent: "Mozilla/5.0 (iPhone) CriOS/130.0 Mobile Safari" });
    expect(getInstallState(win).method).toBe("none");
  });

  test("an app already running standalone offers nothing", () => {
    const win = fakeWindow({
      standalone: true,
      userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Safari/604.1",
    });
    expect(getInstallState(win)).toEqual({ method: "none", installed: true });
  });
});

test("useInstall re-renders when a prompt arrives", () => {
  window.matchMedia = (() => ({ matches: false })) as unknown as typeof window.matchMedia;
  stop = initInstall(window);
  const { result } = renderHook(() => useInstall());
  expect(result.current.method).toBe("none");
  act(() => {
    window.dispatchEvent(installPrompt("accepted"));
  });
  expect(result.current.method).toBe("prompt");
});
