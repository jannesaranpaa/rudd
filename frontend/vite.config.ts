/**
 * Vite config for the Rudd web app, plus the Vitest config for its tests.
 *
 * Plugin order matters: the TanStack Router plugin must come before React,
 * because it generates `src/routeTree.gen.ts` from the files in
 * `src/routes/` and code-splits each route into its own chunk, so a screen's
 * code only loads when the user goes there.
 *
 * Paraglide compiles `messages/{en,fi}.json` into typed message functions in
 * `src/paraglide/` (generated, gitignored). The locale is picked in this
 * order: the user's saved choice (localStorage, written by `setLocale`),
 * then the browser's preferred languages, then English.
 */
import { fileURLToPath } from "node:url";

import { paraglideVitePlugin } from "@inlang/paraglide-js";
import tailwindcss from "@tailwindcss/vite";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import react from "@vitejs/plugin-react";
import { storybookTest } from "@storybook/addon-vitest/vitest-plugin";
import { playwright } from "@vitest/browser-playwright";
import { minimal2023Preset } from "@vite-pwa/assets-generator/config";
import { VitePWA } from "vite-plugin-pwa";
import { defineConfig, type TestProjectInlineConfiguration } from "vitest/config";

/** The accent brown, used behind app icons that the OS crops. */
const BRAND_BROWN = "#603D29";

/** A Vitest project running every story with fixed theme and language. */
function storybookProject(theme: "light" | "dark", locale: "en" | "fi") {
  return {
    extends: true,
    plugins: [storybookTest({ configDir: ".storybook", initialGlobals: { theme, locale } })],
    // Find every dependency before the first test runs. Otherwise Vite
    // discovers imports (a Radix part, another icon) halfway through,
    // re-bundles, and reloads the browser, and with a cold cache, as in
    // CI, test files then fail to import.
    optimizeDeps: {
      // The app entry too: its graph (TanStack Router/Query/DB) also gets
      // pulled in during story runs.
      entries: ["index.html", "src/**/*.stories.tsx", ".storybook/preview.tsx"],
    },
    test: {
      name: `stories-${theme}-${locale}`,
      browser: {
        enabled: true,
        headless: true,
        provider: playwright(),
        instances: [{ browser: "chromium" }],
      },
    },
  } satisfies TestProjectInlineConfiguration;
}

export default defineConfig({
  plugins: [
    paraglideVitePlugin({
      project: "./project.inlang",
      outdir: "./src/paraglide",
      strategy: ["localStorage", "preferredLanguage", "baseLocale"],
      emitTsDeclarations: true,
      // Physical files, identical from every process: the CLI (`pnpm i18n`),
      // the dev server, `vite build` and Vitest. The plugin's default for
      // builds ("virtual-modules") writes a stub tied to one process's
      // virtual-module hash, so running tests or a build while `just dev` is
      // up overwrote it and broke the dev server. One module per message
      // also tree-shakes best.
      outputStructure: "message-modules",
    }),
    tanstackRouter({ target: "react", autoCodeSplitting: true }),
    react(),
    tailwindcss(),
    // Installable PWA (docs/architecture.md §5.1). See src/lib/pwa for the
    // update and install flows.
    VitePWA({
      // A new version waits until the user taps "Reload" in a notification.
      // It never reloads under someone mid-edit.
      registerType: "prompt",
      injectRegister: false,
      // Icons in every size, generated from one source mark.
      pwaAssets: {
        image: "public/logo.svg",
        // Maskable (Android adaptive) and Apple icons are cropped by the OS,
        // so they get a full-bleed brand background instead of the default
        // white padding, which would show as white corners.
        preset: {
          ...minimal2023Preset,
          maskable: { sizes: [512], padding: 0.3, resizeOptions: { background: BRAND_BROWN } },
          apple: { sizes: [180], padding: 0.15, resizeOptions: { background: BRAND_BROWN } },
        },
        overrideManifestIcons: true,
        // The theme script in index.html owns <meta name="theme-color">.
        injectThemeColor: false,
      },
      manifest: {
        name: "Rudd",
        short_name: "Rudd",
        description: "Your makeup collection: what you have, what you use, and how you like it.",
        lang: "en",
        start_url: "/",
        scope: "/",
        display: "standalone",
        background_color: "#f9ede6",
        theme_color: "#f9ede6",
        categories: ["lifestyle", "shopping"],
      },
      workbox: {
        // Precache the app shell so it opens offline. Data comes from the
        // persisted IndexedDB cache (lib/db). Only Latin font subsets: the
        // others are fetched on demand if ever needed.
        //
        // No `webmanifest` here: the plugin adds the manifest itself, and a
        // second entry with a different revision makes Workbox throw while
        // the worker starts. Because that throw is async, the worker still
        // activates, but with nothing cached and no routes, so it silently
        // stops working offline. The pwa e2e test catches that.
        globPatterns: ["**/*.{js,css,html,svg,png,ico}", "**/*-latin-*.woff2"],
        globIgnores: ["**/*-latin-ext-*.woff2"],
        navigateFallback: "/index.html",
        cleanupOutdatedCaches: true,
        runtimeCaching: [
          {
            // Public catalog images: immutable files, so cache-first. Users'
            // own photos (user/…, presigned) are never cached: their URLs
            // expire, and they're personal.
            urlPattern: ({ url }) =>
              /\/catalog\/[^/]+\/(thumb|display)\.(jpg|png)$/.test(url.pathname),
            handler: "CacheFirst",
            options: {
              cacheName: "catalog-images",
              expiration: { maxEntries: 500, maxAgeSeconds: 60 * 60 * 24 * 60 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
        ],
      },
      // The service worker stays off in development: caching would hide
      // code changes.
      devOptions: { enabled: false },
    }),
  ],
  resolve: {
    // `~/lib/api` instead of `../../../lib/api`.
    alias: { "~": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  server: {
    // Must match RUDD_FRONTEND_ORIGIN on the backend, the only origin CORS
    // allows. strictPort fails loudly instead of silently moving to 5174.
    port: 5173,
    strictPort: true,
  },
  test: {
    restoreMocks: true,
    projects: [
      {
        // Unit and component tests in jsdom. They sit next to the code they test.
        extends: true,
        test: {
          name: "unit",
          environment: "jsdom",
          setupFiles: ["./src/test/setup.ts"],
          include: ["src/**/*.test.{ts,tsx}"],
        },
      },
      // Every story is a test: rendered in real Chromium, with its play
      // function run and axe accessibility checks enforced. Two projects
      // cover both themes and both languages without doubling everything.
      storybookProject("light", "en"),
      storybookProject("dark", "fi"),
    ],
  },
});
