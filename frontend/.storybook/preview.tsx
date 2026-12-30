/**
 * Global story setup, shared by the Storybook UI and the story tests.
 *
 * - **Theme toolbar**: light/dark, switching `data-theme` like the app does.
 * - **Language toolbar**: English/Suomi, switching the Paraglide locale and
 *   `<html lang>`. Every story can be reviewed in both languages without
 *   reloading.
 * - **Accessibility**: axe checks every story, and a violation **fails the
 *   test** (`a11y.test: "error"`), in both themes and both languages,
 *   because the story tests run as two Vitest projects (vite.config.ts).
 */
import { withThemeByDataAttribute } from "@storybook/addon-themes";
import type { Decorator, Preview } from "@storybook/react-vite";

import { type Locale, overwriteGetLocale } from "../src/paraglide/runtime";
import "../src/styles/theme.css";

/** Applies the toolbar's language before the story renders. */
const withLocale: Decorator = (Story, context) => {
  const locale = context.globals.locale as Locale;
  overwriteGetLocale(() => locale);
  document.documentElement.lang = locale;
  // Re-mount on change, so every message re-renders in the new language.
  return <Story key={locale} />;
};

const preview: Preview = {
  globalTypes: {
    locale: {
      description: "Language",
      toolbar: {
        title: "Language",
        icon: "globe",
        items: [
          { value: "en", title: "English" },
          { value: "fi", title: "Suomi" },
        ],
        dynamicTitle: true,
      },
    },
  },
  initialGlobals: { locale: "en", theme: "light" },
  decorators: [
    withLocale,
    withThemeByDataAttribute({
      themes: { light: "light", dark: "dark" },
      defaultTheme: "light",
      attributeName: "data-theme",
    }),
  ],
  parameters: {
    layout: "padded",
    a11y: { test: "error" },
    // The theme sets the page background, so Storybook's own picker would
    // only fight it.
    backgrounds: { disable: true },
    controls: { matchers: { color: /(background|color)$/i, date: /Date$/i } },
  },
  tags: ["autodocs"],
};

export default preview;
