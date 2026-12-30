/**
 * Sign in (`/login`). On success: a welcome toast and the cabinet. An
 * account whose email isn't confirmed yet gets a toast that can send a new
 * link (see `features/auth/feedback.ts`).
 */
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";

import { Page } from "~/components/shell/Page";
import { CredentialsForm } from "~/features/auth/CredentialsForm";
import { reportAuthError } from "~/features/auth/feedback";
import { login } from "~/features/auth/session";
import { notify } from "~/lib/notify/notify";
import { m } from "~/paraglide/messages";

export const Route = createFileRoute("/login")({
  component: LoginPage,
});

function LoginPage() {
  const { queryClient } = Route.useRouteContext();
  const navigate = useNavigate();

  return (
    <Page title={m.auth_login_title()}>
      <CredentialsForm
        mode="login"
        onSubmit={async (values) => {
          try {
            await login(queryClient, values);
          } catch (error) {
            reportAuthError(error, values.email);
            throw error;
          }
          notify.success(m.auth_logged_in());
          await navigate({ to: "/" });
        }}
      />
      <p className="text-fg-muted">
        {m.auth_no_account()}{" "}
        <Link to="/register" className="text-accent-fg underline underline-offset-4">
          {m.auth_to_register()}
        </Link>
      </p>
    </Page>
  );
}
