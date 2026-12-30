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
import { defineConfig } from "vitest/config";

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
    environment: "jsdom",
    setupFiles: ["./src/test/setup.ts"],
    // Tests sit next to the code they test.
    include: ["src/**/*.test.{ts,tsx}"],
    restoreMocks: true,
  },
});
