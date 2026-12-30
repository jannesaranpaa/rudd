/**
 * Me (`/me`): your account and settings. For now: who you're signed in as
 * (or the way in), appearance, language, and installing the app. Profile
 * and privacy settings arrive with #22. Then theme and language also sync
 * to the account, instead of staying on this device.
 */
import { createFileRoute, Link } from "@tanstack/react-router";
import { Download, LogIn, LogOut } from "lucide-react";
import { useState } from "react";

import { Page } from "~/components/shell/Page";
import { Button, Field, Select, Skeleton } from "~/components/ui";
import { logout, useSession } from "~/features/auth/session";
import { reportError } from "~/lib/db";
import { notify } from "~/lib/notify/notify";
import { changeLocale, getLocale, type Locale } from "~/lib/i18n";
import { promptInstall, useInstall } from "~/lib/pwa/install";
import { setThemePreference, type ThemePreference, useTheme } from "~/lib/theme/theme";
import { m } from "~/paraglide/messages";

export const Route = createFileRoute("/me")({
  component: MePage,
});

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-4 border-b border-border pb-6">
      <h2 className="text-xl">{title}</h2>
      {children}
    </section>
  );
}

/** Who's signed in, with a way out. Or, signed out, the way in. */
function Account() {
  const { queryClient, persister } = Route.useRouteContext();
  const session = useSession();
  const [leaving, setLeaving] = useState(false);
  const me = session.data;

  if (me === undefined && session.isPending) {
    return <Skeleton className="h-12 w-full" />;
  }
  if (!me) {
    return (
      <>
        <p className="text-fg-muted">{m.me_signed_out_body()}</p>
        <div className="flex flex-wrap items-center gap-4">
          <Button asChild>
            <Link to="/login">
              <LogIn aria-hidden />
              {m.auth_to_login()}
            </Link>
          </Button>
          <Link to="/register" className="text-accent-fg underline underline-offset-4">
            {m.auth_to_register()}
          </Link>
        </div>
      </>
    );
  }
  return (
    <>
      <p className="wrap-anywhere">{m.me_signed_in_as({ email: me.email })}</p>
      <Button
        variant="secondary"
        icon={<LogOut />}
        loading={leaving}
        className="self-start"
        onClick={() => {
          setLeaving(true);
          logout(queryClient, persister)
            .then(
              () => {
                notify.success(m.auth_logged_out());
              },
              (error: unknown) => {
                reportError(error);
              },
            )
            .finally(() => {
              setLeaving(false);
            });
        }}
      >
        {m.auth_logout()}
      </Button>
    </>
  );
}

function MePage() {
  const { preference } = useTheme();
  const install = useInstall();

  return (
    <Page title={m.nav_me()}>
      <Section title={m.me_account()}>
        <Account />
      </Section>

      <Section title={m.me_appearance()}>
        <Field label={m.me_theme()}>
          <Select
            value={preference}
            onValueChange={(value) => {
              setThemePreference(value as ThemePreference);
            }}
            options={[
              { value: "system", label: m.theme_system() },
              { value: "light", label: m.theme_light() },
              { value: "dark", label: m.theme_dark() },
            ]}
          />
        </Field>
        <Field label={m.me_language()}>
          <Select
            value={getLocale()}
            onValueChange={(value) => {
              changeLocale(value as Locale);
            }}
            options={[
              // Each language is named in itself, so people can find their own.
              { value: "en", label: m.language_name_en() },
              { value: "fi", label: m.language_name_fi() },
            ]}
          />
        </Field>
      </Section>

      {install.method !== "none" && (
        <Section title={m.me_install()}>
          <p className="text-fg-muted">
            {install.method === "prompt" ? m.me_install_body() : m.pwa_install_ios_hint()}
          </p>
          {install.method === "prompt" && (
            <Button
              variant="secondary"
              icon={<Download />}
              onClick={() => {
                void promptInstall();
              }}
              className="self-start"
            >
              {m.me_install_button()}
            </Button>
          )}
        </Section>
      )}
    </Page>
  );
}
