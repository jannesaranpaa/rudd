import { afterEach, expect, test, vi } from "vitest";

import { overwriteGetLocale } from "../../paraglide/runtime";
import { getNotifications, notify } from "../notify/notify";
import { type RegisterSW, setUpServiceWorker } from "./update";

afterEach(() => {
  notify.clear();
  overwriteGetLocale(() => "en");
});

/** A fake registerSW that hands the callbacks back to the test. */
function fakeRegister() {
  let callbacks: Parameters<RegisterSW>[0] = {};
  const update = vi.fn(() => Promise.resolve());
  const register: RegisterSW = (options) => {
    callbacks = options;
    return update;
  };
  return { register, update, fire: () => callbacks };
}

test("tells the user once the app works offline", () => {
  const sw = fakeRegister();
  setUpServiceWorker(sw.register);
  sw.fire().onOfflineReady?.();
  expect(getNotifications()).toMatchObject([{ kind: "info", message: "Rudd now works offline." }]);
});

test("offers a reload for a new version, and applies it only when asked", () => {
  const sw = fakeRegister();
  setUpServiceWorker(sw.register);
  sw.fire().onNeedRefresh?.();

  const [notification] = getNotifications();
  expect(notification?.message).toBe("A new version of Rudd is available.");
  expect(notification?.action?.label).toBe("Reload");
  expect(sw.update).not.toHaveBeenCalled();

  notification?.action?.onSelect();
  expect(sw.update).toHaveBeenCalledWith(true);
});

test("speaks Finnish", () => {
  overwriteGetLocale(() => "fi");
  const sw = fakeRegister();
  setUpServiceWorker(sw.register);
  sw.fire().onNeedRefresh?.();
  expect(getNotifications()[0]).toMatchObject({
    message: "Ruddista on saatavilla uusi versio.",
    action: { label: "Päivitä" },
  });
});

test("registration failures are logged, not shown: the app still works online", () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
  const sw = fakeRegister();
  setUpServiceWorker(sw.register);
  sw.fire().onRegisterError?.(new Error("blocked"));
  expect(getNotifications()).toEqual([]);
  expect(log).toHaveBeenCalled();
});
