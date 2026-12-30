/**
 * Create an account (`/register`). Registering never signs in by itself:
 * the next step is the link in the email, which confirms the address and
 * signs in (`/verify-email`). Until then this page shows where the link
 * went, and how to get a new one.
 */
import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";

import { Page } from "~/components/shell/Page";
import { CheckInbox } from "~/features/auth/CheckInbox";
import { CredentialsForm } from "~/features/auth/CredentialsForm";
import { reportAuthError, resendWithFeedback } from "~/features/auth/feedback";
import { register } from "~/features/auth/session";
import { m } from "~/paraglide/messages";

export const Route = createFileRoute("/register")({
  component: RegisterPage,
});

function RegisterPage() {
  // The address the link went to, once registered.
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [lastEmail, setLastEmail] = useState("");

  return (
    <Page title={m.auth_register_title()}>
      {sentTo === null ? (
        <>
          <CredentialsForm
            mode="register"
            defaultEmail={lastEmail}
            onSubmit={async (values) => {
              try {
                await register(values);
              } catch (error) {
                reportAuthError(error);
                throw error;
              }
              setSentTo(values.email.trim());
            }}
          />
          <p className="text-fg-muted">
            {m.auth_have_account()}{" "}
            <Link to="/login" className="text-accent-fg underline underline-offset-4">
              {m.auth_to_login()}
            </Link>
          </p>
        </>
      ) : (
        <CheckInbox
          email={sentTo}
          onResend={() => resendWithFeedback(sentTo)}
          onStartOver={() => {
            setLastEmail(sentTo);
            setSentTo(null);
          }}
        />
      )}
    </Page>
  );
}
