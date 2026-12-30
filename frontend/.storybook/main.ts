/**
 * Storybook: the workshop for reviewing and testing components and pages
 * in isolation (CLAUDE.md: every component has a story).
 *
 * It reuses the app's `vite.config.ts`, so stories get the same Tailwind
 * theme, Paraglide messages and `~` alias as the app.
 */
import type { StorybookConfig } from "@storybook/react-vite";

const config: StorybookConfig = {
  stories: ["../src/**/*.stories.@(ts|tsx)"],
  // The app's public folder, so stories can use real assets like the logo.
  staticDirs: ["../public"],
  addons: [
    "@storybook/addon-docs",
    "@storybook/addon-a11y",
    "@storybook/addon-themes",
    "@storybook/addon-vitest",
  ],
  framework: { name: "@storybook/react-vite", options: {} },
  core: { disableTelemetry: true },
};

export default config;
