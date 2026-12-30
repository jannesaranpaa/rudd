/**
 * Me (`/me`): your profile and settings. For now: appearance, language,
 * and installing the app. Profile, account and privacy settings arrive
 * with accounts (#22). Then theme and language also sync to the account,
 * instead of staying on this device.
 */
import { createFileRoute } from "@tanstack/react-router";
import { Download } from "lucide-react";

import { Page } from "~/components/shell/Page";
import { Button, Field, Select } from "~/components/ui";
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

function MePage() {
  const { preference } = useTheme();
  const install = useInstall();

  return (
    <Page title={m.nav_me()}>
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
