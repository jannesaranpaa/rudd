/**
 * ESLint flat config for the web app.
 *
 * - TypeScript: typescript-eslint's strict, type-aware presets.
 * - React: @eslint-react (type-aware) and the official hooks rules.
 * - Accessibility: jsx-a11y (strict), because accessibility is a
 *   requirement, not a nice-to-have.
 * - i18n: no hardcoded user-visible text (see eslint.i18n.js).
 *
 * Formatting is Prettier's job, so no stylistic rules here.
 */
import js from "@eslint/js";
import react from "@eslint-react/eslint-plugin";
import jsxA11y from "eslint-plugin-jsx-a11y-x";
import reactHooks from "eslint-plugin-react-hooks";
import storybook from "eslint-plugin-storybook";
import { defineConfig, globalIgnores } from "eslint/config";
import globals from "globals";
import tseslint from "typescript-eslint";

import { i18nRestrictions } from "./eslint.i18n.js";

export default defineConfig(
  globalIgnores([
    "dist",
    "coverage",
    "src/routeTree.gen.ts",
    "src/lib/api/schema.d.ts",
    "src/paraglide",
  ]),
  {
    files: ["**/*.{ts,tsx}"],
    extends: [
      js.configs.recommended,
      tseslint.configs.strictTypeChecked,
      react.configs["recommended-type-checked"],
      reactHooks.configs.flat.recommended,
      jsxA11y.configs.strict,
    ],
    languageOptions: {
      globals: globals.browser,
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      "no-restricted-syntax": ["error", ...i18nRestrictions],
      // Numbers and booleans in template strings are fine and common.
      "@typescript-eslint/restrict-template-expressions": [
        "error",
        { allowNumber: true, allowBoolean: true },
      ],
    },
  },
  {
    // Tests and stories may use literal text. Tests assert on what users
    // see and are named for developers. Stories hold sample data (product
    // names, prices) and token labels for reviewing components, while the
    // components themselves still get their UI text from messages.
    files: ["**/*.test.{ts,tsx}", "src/test/**", "**/*.stories.{ts,tsx}"],
    rules: { "no-restricted-syntax": "off" },
  },
  ...storybook.configs["flat/recommended"],
  {
    // Plain JS tool configs aren't part of the TS project.
    files: ["*.js"],
    extends: [js.configs.recommended],
    languageOptions: { globals: globals.node },
  },
);
