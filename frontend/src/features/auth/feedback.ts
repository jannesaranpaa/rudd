/**
 * Feedback for the auth calls, which aren't collection mutations and so
 * don't go through `withFeedback`. Failures are toasts like everywhere
 * else, with one addition: signing in to an account whose email isn't
 * confirmed yet offers to send a new link, right in the toast.
 */
import { isApiError } from "~/lib/api/errors";
import { reportError } from "~/lib/db";
import { translateError } from "~/lib/i18n";
import { notify } from "~/lib/notify/notify";
import { m } from "~/paraglide/messages";

import { resendVerification } from "./session";

/** Sends a new verification link, and says so. */
export async function resendWithFeedback(email: string): Promise<void> {
  try {
    await resendVerification(email);
    notify.success(m.auth_resent({ email: email.trim() }));
  } catch (error) {
    reportError(error);
  }
}

/** Reports a failed auth call. `email` is what the user typed, if any. */
export function reportAuthError(error: unknown, email?: string): void {
  if (isApiError(error) && error.code === "auth.email_not_verified" && email !== undefined) {
    notify.error(translateError(error).message, {
      action: {
        label: m.auth_resend(),
        onSelect: () => {
          void resendWithFeedback(email);
        },
      },
    });
    return;
  }
  reportError(error);
}
