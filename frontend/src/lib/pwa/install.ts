/**
 * # Installing Rudd to the home screen
 *
 * Rudd is meant to be installed as an app (plan: PWA, no native apps). How
 * that works depends on the browser:
 *
 * - **Chromium (Android, desktop)** fires `beforeinstallprompt`. We keep the
 *   event and show our own "Install" button at a calm moment, instead of
 *   the browser's banner at a random one. Calling {@link promptInstall}
 *   shows the native dialog.
 * - **iOS Safari** has no such event. Installing is done through Share →
 *   Add to Home Screen, so the UI shows short instructions instead
 *   (`method: "ios-instructions"`).
 * - **Already installed** (running standalone): nothing to offer.
 *
 * {@link useInstall} gives components the current state. The button and
 * instructions live in the app shell (#16).
 */
import { useSyncExternalStore } from "react";

/** The `beforeinstallprompt` event (Chromium only, not in TS's DOM types). */
export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

/** How Rudd can be installed right now, if at all. */
export type InstallMethod = "prompt" | "ios-instructions" | "none";

export interface InstallState {
  /** What the UI should offer. */
  method: InstallMethod;
  /** True when Rudd is already running as an installed app. */
  installed: boolean;
}

let deferred: BeforeInstallPromptEvent | null = null;
let installedNow = false;
const listeners = new Set<() => void>();
let snapshot: InstallState | undefined;

function isStandalone(win: Window): boolean {
  return (
    win.matchMedia("(display-mode: standalone)").matches ||
    // iOS Safari's own flag for home-screen apps.
    (win.navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

function isIosSafari(nav: Navigator): boolean {
  const ios =
    /iPhone|iPad|iPod/.test(nav.userAgent) ||
    // iPadOS reports itself as a Mac, but with touch.
    (/Macintosh/.test(nav.userAgent) && nav.maxTouchPoints > 1);
  // Other iOS browsers can't install PWAs before iOS 16.4, and the
  // instructions refer to Safari's share sheet.
  return ios && !/CriOS|FxiOS|EdgiOS/.test(nav.userAgent);
}

/** Works out the current install state. */
export function getInstallState(win: Window = window): InstallState {
  const installed = installedNow || isStandalone(win);
  let method: InstallMethod = "none";
  if (!installed && deferred) method = "prompt";
  else if (!installed && isIosSafari(win.navigator)) method = "ios-instructions";

  if (snapshot?.method !== method || snapshot.installed !== installed) {
    snapshot = { method, installed };
  }
  return snapshot;
}

function changed(): void {
  for (const listener of listeners) listener();
}

/**
 * Shows the browser's install dialog. Only possible when
 * `method === "prompt"`. Resolves to whether the user accepted.
 */
export async function promptInstall(): Promise<boolean> {
  const event = deferred;
  if (!event) return false;
  // The event can only be used once.
  deferred = null;
  changed();
  await event.prompt();
  const { outcome } = await event.userChoice;
  return outcome === "accepted";
}

/** Starts listening for install events. Call once at startup. Returns a cleanup function. */
export function initInstall(win: Window = window): () => void {
  const onPrompt = (event: Event) => {
    // Keep the event, so the browser doesn't show its own banner.
    event.preventDefault();
    deferred = event as BeforeInstallPromptEvent;
    changed();
  };
  const onInstalled = () => {
    installedNow = true;
    deferred = null;
    changed();
  };
  win.addEventListener("beforeinstallprompt", onPrompt);
  win.addEventListener("appinstalled", onInstalled);
  return () => {
    win.removeEventListener("beforeinstallprompt", onPrompt);
    win.removeEventListener("appinstalled", onInstalled);
  };
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const read = () => getInstallState();

/** React hook: how Rudd can be installed right now. */
export function useInstall(): InstallState {
  return useSyncExternalStore(subscribe, read, read);
}

/** Forgets captured state. Tests only. */
export function resetInstallForTests(): void {
  deferred = null;
  installedNow = false;
  snapshot = undefined;
}
