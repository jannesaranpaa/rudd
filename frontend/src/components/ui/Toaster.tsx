/**
 * # Toaster
 *
 * Renders the notifications sent with `notify()` (`lib/notify`) as toasts:
 * the immediate success and failure feedback every action gets
 * (docs/architecture.md §5.3). Mount it once, in the root layout. Feature
 * code never renders toasts itself. It calls `notify.success(...)` or uses
 * `withFeedback`.
 *
 * It's built on Radix Toast:
 *
 * - **Announcements**: errors are announced assertively (they interrupt,
 *   because the user may need to act), while success and info messages are
 *   polite.
 * - **Timing**: each toast hides after its duration, and the timer pauses
 *   while hovered or focused, so nobody loses a message mid-read. Swiping
 *   down dismisses it.
 * - **Keyboard**: F8 jumps to the notifications region.
 * - **Actions** like "Undo" or "Reload" are real buttons. Their label is
 *   also given to screen readers as the alternative.
 *
 * Toasts stack at the bottom of the screen, within thumb reach on phones,
 * and above the bottom navigation once the app shell has one.
 */
import { CircleAlert, CircleCheck, Info, X } from "lucide-react";
import { Toast } from "radix-ui";

import { cn } from "~/lib/cn";
import {
  type Notification,
  type NotificationKind,
  notify,
  useNotifications,
} from "~/lib/notify/notify";
import { m } from "~/paraglide/messages";

const ICONS: Record<NotificationKind, typeof Info> = {
  success: CircleCheck,
  error: CircleAlert,
  info: Info,
};

const ICON_COLOR: Record<NotificationKind, string> = {
  success: "text-accent-fg",
  error: "text-danger",
  info: "text-fg-muted",
};

export function Toaster() {
  const notifications = useNotifications();
  return (
    <Toast.Provider swipeDirection="down" label={m.ui_notifications()}>
      {notifications.map((notification) => (
        <ToastItem key={notification.id} notification={notification} />
      ))}
      <Toast.Viewport
        className={cn(
          "fixed inset-x-0 bottom-0 z-[60] mx-auto flex w-full max-w-md flex-col gap-2 p-4",
          // Above the 5rem bottom navigation and the phone's home indicator.
          "pb-[calc(6rem+env(safe-area-inset-bottom))] outline-none",
        )}
      />
    </Toast.Provider>
  );
}

function ToastItem({ notification }: { notification: Notification }) {
  const Icon = ICONS[notification.kind];
  const dismiss = () => {
    notify.dismiss(notification.id);
  };
  return (
    <Toast.Root
      duration={notification.durationMs}
      type={notification.kind === "error" ? "foreground" : "background"}
      onOpenChange={(open) => {
        if (!open) dismiss();
      }}
      className={cn(
        "flex animate-pop-in items-start gap-3 rounded-lg border bg-bg p-4 shadow-overlay",
        notification.kind === "error" ? "border-danger" : "border-border",
        "data-[swipe=end]:hidden data-[swipe=move]:translate-y-(--radix-toast-swipe-move-y)",
      )}
    >
      <Icon aria-hidden className={cn("mt-0.5 size-5 shrink-0", ICON_COLOR[notification.kind])} />
      <div className="flex flex-1 flex-col gap-1">
        <Toast.Title className="text-base text-fg">{notification.message}</Toast.Title>
        {notification.description !== undefined && (
          <Toast.Description className="text-sm text-fg-muted">
            {notification.description}
          </Toast.Description>
        )}
      </div>
      {notification.action && (
        <Toast.Action
          altText={notification.action.label}
          onClick={notification.action.onSelect}
          className="h-10 shrink-0 cursor-pointer rounded-full border border-border-control px-4 text-sm font-semibold text-fg hover:bg-surface"
        >
          {notification.action.label}
        </Toast.Action>
      )}
      <Toast.Close
        aria-label={m.ui_dismiss()}
        className="-me-1 -mt-1 inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-full text-fg-muted hover:bg-surface"
      >
        <X aria-hidden className="size-4" />
      </Toast.Close>
    </Toast.Root>
  );
}
