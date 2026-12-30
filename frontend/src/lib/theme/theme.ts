/**
 * # Light and dark mode
 *
 * The user picks **system** (the default: follow the OS), **light** or
 * **dark**. The resolved theme is written to `<html data-theme>`, which
 * switches every color token in `styles/theme.css`.
 *
 * ## No flash
 *
 * Painting in the wrong theme and then switching is jarring, especially
 * a bright flash on a dark phone at night. So `index.html` contains a tiny
 * inline script that runs **before first paint**: it reads the same
 * localStorage key and applies the theme. This module takes over after
 * React loads: it changes the preference, follows OS changes while on
 * "system", and keeps the browser UI color (`<meta name="theme-color">`) in
 * step. `theme.test.ts` runs the inline script to make sure both agree.
 *
 * The preference is stored per device in localStorage. Syncing it to the
 * user's account settings comes with the settings page (#22), which calls
 * {@link setThemePreference}.
 */
import { useSyncExternalStore } from "react";

/** What the user chose. */
export type ThemePreference = "system" | "light" | "dark";
/** What is actually shown. */
export type Theme = "light" | "dark";

/** localStorage key. index.html's inline script reads the same key. */
export const THEME_STORAGE_KEY = "rudd-theme";

/** Background colors for `<meta name="theme-color">`. Must match `--palette-bg` in theme.css. */
export const THEME_BACKGROUND: Record<Theme, string> = { light: "#f9ede6", dark: "#181716" };

const DARK_QUERY = "(prefers-color-scheme: dark)";

function isPreference(value: unknown): value is ThemePreference {
  return value === "system" || value === "light" || value === "dark";
}

/** The saved preference, or "system" if none or unreadable. */
export function getThemePreference(storage: Storage = localStorage): ThemePreference {
  try {
    const value = storage.getItem(THEME_STORAGE_KEY);
    return isPreference(value) ? value : "system";
  } catch {
    // Storage can be blocked (privacy modes). Fall back to the OS setting.
    return "system";
  }
}

/** Turns a preference into the theme to show. */
export function resolveTheme(preference: ThemePreference, systemPrefersDark: boolean): Theme {
  if (preference === "system") return systemPrefersDark ? "dark" : "light";
  return preference;
}

function systemPrefersDark(): boolean {
  return window.matchMedia(DARK_QUERY).matches;
}

/** Applies a theme to the document: `data-theme` plus the browser UI color. */
export function applyTheme(theme: Theme, doc: Document = document): void {
  doc.documentElement.dataset.theme = theme;
  let meta = doc.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (!meta) {
    meta = doc.createElement("meta");
    meta.name = "theme-color";
    doc.head.append(meta);
  }
  meta.content = THEME_BACKGROUND[theme];
}

// ── Store: lets React re-render when the preference or OS setting changes ──

const listeners = new Set<() => void>();
let snapshot: { preference: ThemePreference; theme: Theme } | undefined;

function current() {
  const preference = getThemePreference();
  const theme = resolveTheme(preference, systemPrefersDark());
  if (snapshot?.preference !== preference || snapshot.theme !== theme) {
    snapshot = { preference, theme };
  }
  return snapshot;
}

function refresh(): void {
  applyTheme(current().theme);
  for (const listener of listeners) listener();
}

/** Saves a new preference and applies it immediately. */
export function setThemePreference(preference: ThemePreference): void {
  try {
    if (preference === "system") localStorage.removeItem(THEME_STORAGE_KEY);
    else localStorage.setItem(THEME_STORAGE_KEY, preference);
  } catch {
    // Can't persist. Still apply it for this visit.
  }
  refresh();
}

/**
 * Starts following the OS setting, which matters while the preference is
 * "system", and applies the current theme. Call once at startup. Returns
 * a function that stops listening (for tests).
 */
export function initTheme(): () => void {
  const media = window.matchMedia(DARK_QUERY);
  media.addEventListener("change", refresh);
  refresh();
  return () => {
    media.removeEventListener("change", refresh);
  };
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** React hook: the user's preference and the theme being shown. */
export function useTheme(): { preference: ThemePreference; theme: Theme } {
  return useSyncExternalStore(subscribe, current, current);
}
