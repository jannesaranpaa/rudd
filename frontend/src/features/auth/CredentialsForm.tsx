/**
 * # CredentialsForm
 *
 * Email and password, for signing in (`mode="login"`) or creating an
 * account (`mode="register"`). One component, because the two forms must
 * look and behave the same: same fields, same order, same keyboard.
 *
 * - **Password managers**: `autocomplete` is `email`, and
 *   `current-password` or `new-password` by mode, so they fill in or
 *   suggest a strong password.
 * - **Checks before sending**: both fields are required, and a new
 *   password needs at least 10 characters (the server's rule too). The
 *   rule is shown as a hint up front, not only after a mistake.
 * - **Server errors**: `onSubmit` may reject with an `ApiError`. Invalid
 *   fields from a `validation_failed` error appear on the fields. Telling
 *   the user what went wrong overall (a toast) is the caller's job, so the
 *   form stays free of side effects and easy to test.
 */
import { useForm } from "@tanstack/react-form";
import { useState } from "react";

import { Button, Field, Input, PasswordInput } from "~/components/ui";
import { fieldErrors, isApiError } from "~/lib/api/errors";
import { translateFieldError } from "~/lib/i18n";
import { m } from "~/paraglide/messages";

/** Shortest password the server accepts (`PASSWORD_MIN` in the auth DTOs). */
export const PASSWORD_MIN = 10;

export interface Credentials {
  email: string;
  password: string;
}

export interface CredentialsFormProps {
  mode: "login" | "register";
  /** Sends the credentials. May reject with an `ApiError`. */
  onSubmit: (values: Credentials) => Promise<void>;
  /** Pre-fills the email, e.g. after "use a different address". */
  defaultEmail?: string;
}

type ServerErrors = { [K in keyof Credentials]?: string | undefined };

export function CredentialsForm({ mode, onSubmit, defaultEmail = "" }: CredentialsFormProps) {
  const [serverErrors, setServerErrors] = useState<ServerErrors>({});
  const register = mode === "register";

  const form = useForm({
    defaultValues: { email: defaultEmail, password: "" },
    onSubmit: async ({ value }) => {
      setServerErrors({});
      try {
        await onSubmit(value);
      } catch (error) {
        if (!isApiError(error)) throw error;
        const byPath = fieldErrors(error);
        const first = (path: keyof Credentials) => {
          const field = byPath[path]?.[0];
          return field && translateFieldError(field);
        };
        setServerErrors({ email: first("email"), password: first("password") });
      }
    },
  });

  return (
    <form
      noValidate
      className="flex flex-col gap-6"
      onSubmit={(event) => {
        event.preventDefault();
        void form.handleSubmit();
      }}
    >
      <form.Field
        name="email"
        validators={{
          onSubmit: ({ value }) => (value.trim() === "" ? m.validation_required() : undefined),
        }}
      >
        {(field) => (
          <Field
            label={m.auth_email()}
            error={field.state.meta.errors[0] ?? serverErrors.email}
            required
          >
            <Input
              name={field.name}
              type="email"
              inputMode="email"
              autoComplete="email"
              autoCapitalize="none"
              spellCheck={false}
              value={field.state.value}
              onBlur={field.handleBlur}
              onChange={(event) => {
                field.handleChange(event.target.value);
              }}
            />
          </Field>
        )}
      </form.Field>

      <form.Field
        name="password"
        validators={{
          onSubmit: ({ value }) => {
            if (value === "") return m.validation_required();
            if (register && value.length < PASSWORD_MIN) return m.auth_password_too_short();
            return undefined;
          },
        }}
      >
        {(field) => (
          <Field
            label={m.auth_password()}
            hint={register ? m.auth_password_new_hint() : undefined}
            error={field.state.meta.errors[0] ?? serverErrors.password}
            required
          >
            <PasswordInput
              name={field.name}
              autoComplete={register ? "new-password" : "current-password"}
              value={field.state.value}
              onBlur={field.handleBlur}
              onChange={(event) => {
                field.handleChange(event.target.value);
              }}
            />
          </Field>
        )}
      </form.Field>

      <form.Subscribe selector={(state) => state.isSubmitting}>
        {(submitting) => (
          <Button type="submit" block loading={submitting}>
            {register ? m.auth_register_submit() : m.auth_login_submit()}
          </Button>
        )}
      </form.Subscribe>
    </form>
  );
}
