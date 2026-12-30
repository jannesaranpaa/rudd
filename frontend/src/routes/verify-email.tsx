/**
 * Confirm the email address (`/verify-email?token=…`): where the link in
 * the verification email leads. It sends the token once, which confirms the
 * address and signs in, then goes to the cabinet, replacing this page in
 * the history so the one-time token doesn't linger there.
 *
 * A used or expired link explains what to do instead.
 */
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";

import { Page } from "~/components/shell/Page";
import { Button, Spinner } from "~/components/ui";
import { verifyEmail } from "~/features/auth/session";
import { type ApiError, isApiError } from "~/lib/api/errors";
import { reportError } from "~/lib/db";
import { translateError } from "~/lib/i18n";
import { notify } from "~/lib/notify/notify";
import { m } from "~/paraglide/messages";

export const Route = createFileRoute("/verify-email")({
  validateSearch: (search: Record<string, unknown>): { token?: string } =>
    typeof search.token === "string" ? { token: search.token } : {},
  component: VerifyEmailPage,
});

function VerifyEmailPage() {
  const { token } = Route.useSearch();
  const { queryClient } = Route.useRouteContext();
  const navigate = useNavigate();
  const [failure, setFailure] = useState<ApiError | null>(null);
  // A token works once, and React's development mode runs effects twice.
  // The second run must not send the same token again and fail.
  const sentRef = useRef(false);

  useEffect(() => {
    if (token === undefined || sentRef.current) return;
    sentRef.current = true;
    verifyEmail(queryClient, token).then(
      async () => {
        notify.success(m.auth_verified());
        await navigate({ to: "/", replace: true });
      },
      (error: unknown) => {
        if (isApiError(error)) setFailure(error);
        reportError(error);
      },
    );
  }, [token, queryClient, navigate]);

  return (
    <Page title={m.auth_verify_title()}>
      {token === undefined ? (
        <p>{m.auth_verify_missing_token()}</p>
      ) : failure === null ? (
        <p role="status" className="flex items-center gap-3 text-fg-muted">
          <Spinner decorative />
          {m.auth_verifying()}
        </p>
      ) : (
        <>
          <p>{translateError(failure).message}</p>
          <p className="text-fg-muted">{m.auth_verify_failed_body()}</p>
          <div className="flex flex-wrap gap-3">
            <Button asChild>
              <Link to="/login">{m.auth_to_login()}</Link>
            </Button>
            <Button asChild variant="secondary">
              <Link to="/register">{m.auth_to_register()}</Link>
            </Button>
          </div>
        </>
      )}
    </Page>
  );
}
