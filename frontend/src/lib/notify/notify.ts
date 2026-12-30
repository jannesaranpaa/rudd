/**
 * # Notifications
 *
 * `notify` is how any code, including non-React code like collection
 * mutation handlers, tells the user that something happened. Every
 * mutation ends in feedback (docs/architecture.md §5.3):
 *
 * ```ts
 * notify.success(m.unit_added({ name }));
 * notify.error(m.error_save_failed(), { description: m.error_offline_hint() });
 * ```
 *
 * It's a tiny framework-free store. The toast UI (Radix Toast, #15)
 * subscribes with {@link useNotifications} and renders whatever is in it.
 * Keeping the store separate from the UI means mutation code never imports
 * React, and the store is trivial to test.
 *
 * Messages are **already-translated strings**. Callers pass Paraglide
 * messages, so this module never deals with languages.
 */
import { useSyncExternalStore } from "react";

/** How a notification looks and how urgently it's announced. */
export type NotificationKind = "success" | "error" | "info";

/** An optional button on a notification, e.g. "Undo" or "Retry". */
export interface NotificationAction {
  /** Translated button label. */
  label: string;
  /** Runs when the button is pressed. The notification is dismissed afterwards. */
  onSelect: () => void;
}

/** One notification on screen. */
export interface Notification {
  /** Unique id, used to dismiss it. */
  id: string;
  /** Visual style and announcement urgency. */
  kind: NotificationKind;
  /** The main message, already translated. */
  message: string;
  /** Optional second line, e.g. what to do next, or a request id. */
  description?: string;
  /** Optional action button. */
  action?: NotificationAction;
  /** Milliseconds before it hides itself. */
  durationMs: number;
}

/** Options when showing a notification. */
export interface NotifyOptions {
  description?: string;
  action?: NotificationAction;
  durationMs?: number;
}

/**
 * Default display times. Errors stay longer, because they usually tell the
 * user to do something, and people need time to read that.
 */
export const DEFAULT_DURATION_MS: Record<NotificationKind, number> = {
  success: 4_000,
  info: 5_000,
  error: 8_000,
};

/** At most this many notifications at once. The oldest is dropped first. */
export const MAX_VISIBLE = 3;

type Listener = () => void;

let notifications: readonly Notification[] = [];
const listeners = new Set<Listener>();
let nextId = 0;

function emit(next: readonly Notification[]): void {
  notifications = next;
  for (const listener of listeners) listener();
}

function show(kind: NotificationKind, message: string, options: NotifyOptions = {}): string {
  const id = `n${String(++nextId)}`;
  const notification: Notification = {
    id,
    kind,
    message,
    durationMs: options.durationMs ?? DEFAULT_DURATION_MS[kind],
    ...(options.description !== undefined && { description: options.description }),
    ...(options.action !== undefined && { action: options.action }),
  };
  emit([...notifications, notification].slice(-MAX_VISIBLE));
  return id;
}

/** Shows notifications. Each method returns the new notification's id. */
export const notify = {
  /** Something the user did worked. */
  success: (message: string, options?: NotifyOptions) => show("success", message, options),
  /** Something failed. Say what, and what to do about it. */
  error: (message: string, options?: NotifyOptions) => show("error", message, options),
  /** Neutral information. */
  info: (message: string, options?: NotifyOptions) => show("info", message, options),
  /** Hides a notification. Unknown ids are ignored. */
  dismiss(id: string): void {
    if (notifications.some((n) => n.id === id)) {
      emit(notifications.filter((n) => n.id !== id));
    }
  },
  /** Hides all notifications, e.g. on logout. */
  clear(): void {
    if (notifications.length > 0) emit([]);
  },
};

/** Current notifications, oldest first. Same reference until something changes. */
export function getNotifications(): readonly Notification[] {
  return notifications;
}

/** Calls `listener` after every change. Returns an unsubscribe function. */
export function subscribe(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** React hook: the current notifications, re-rendering on change. */
export function useNotifications(): readonly Notification[] {
  return useSyncExternalStore(subscribe, getNotifications, getNotifications);
}
