/**
 * # App updates and offline readiness
 *
 * Registers the service worker (production builds only) and tells the user
 * about its two events through `notify`:
 *
 * - **Offline ready**: the first visit has cached the app shell, so Rudd now
 *   opens without a connection. It's shown once, as an info message.
 * - **Update available**: a new version has been downloaded. It's applied
 *   only when the user taps "Reload" (`registerType: "prompt"`), so the page
 *   never reloads under someone in the middle of adding a product. The
 *   message stays on screen until dismissed.
 *
 * Messages come from Paraglide, so both are in the user's language.
 */
import { m } from "../../paraglide/messages";
import { notify } from "../notify/notify";

/** The registration API from `virtual:pwa-register`, injectable for tests. */
export type RegisterSW = (options: {
  onNeedRefresh?: () => void;
  onOfflineReady?: () => void;
  onRegisterError?: (error: unknown) => void;
}) => (reloadPage?: boolean) => Promise<void>;

/** Long enough to read, and the user can still act on it via the action. */
const UPDATE_DURATION_MS = 60 * 60 * 1000;

/**
 * Wires the service worker events to notifications. Returns the function
 * that activates a waiting update (for tests).
 */
export function setUpServiceWorker(register: RegisterSW): () => Promise<void> {
  const update = register({
    onOfflineReady() {
      notify.info(m.pwa_offline_ready());
    },
    onNeedRefresh() {
      notify.info(m.pwa_update_available(), {
        durationMs: UPDATE_DURATION_MS,
        action: {
          label: m.pwa_update_reload(),
          onSelect: () => {
            void update(true);
          },
        },
      });
    },
    onRegisterError(error) {
      // The app works without a service worker, just not offline.
      console.error("Service worker registration failed", error);
    },
  });
  return () => update(true);
}

/** Registers the service worker in production builds. Called once from main. */
export async function initServiceWorker(): Promise<void> {
  if (!import.meta.env.PROD || !("serviceWorker" in navigator)) return;
  const { registerSW } = await import("virtual:pwa-register");
  setUpServiceWorker(registerSW);
}
