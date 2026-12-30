/**
 * Tests for the "no hardcoded user-visible text" lint rules
 * (`eslint.i18n.js`). These rules guard a product requirement (every text
 * exists in English and Finnish), so they're tested like product code.
 */
import { Linter } from "eslint";
import tseslint from "typescript-eslint";
import { describe, expect, test } from "vitest";

import { i18nRestrictions } from "../../eslint.i18n.js";

const linter = new Linter({ configType: "flat" });

/** Lint a TSX snippet with only the i18n rules and return the messages. */
function lint(code: string) {
  return linter.verify(
    code,
    [
      {
        files: ["**/*.tsx"],
        languageOptions: {
          parser: tseslint.parser,
          parserOptions: { ecmaFeatures: { jsx: true } },
        },
        rules: { "no-restricted-syntax": ["error", ...i18nRestrictions] },
      },
    ],
    "snippet.tsx",
  );
}

describe("flags hardcoded user-visible text", () => {
  test.each([
    ["text between tags", `<p>Hello</p>`],
    ["string expression child", `<p>{"Hello"}</p>`],
    ["template literal child", "<p>{`Hello ${name}`}</p>"],
    ["fragment child", `<>{"Hello"}</>`],
    ["alt", `<img alt="Lipstick" src={src} />`],
    ["aria-label", `<button aria-label="Close" />`],
    ["aria-label expression", `<button aria-label={"Close"} />`],
    ["title", `<span title="Expires soon" />`],
    ["placeholder", `<input placeholder="Search" />`],
    ["label prop", `<Field label="Name" />`],
  ])("%s", (_, jsx) => {
    const messages = lint(`const x = ${jsx};`);
    expect(messages).toHaveLength(1);
    expect(messages[0]?.message).toMatch(/translation key/);
  });
});

describe("allows what isn't translatable text", () => {
  test.each([
    ["translated text", `<p>{m.greeting()}</p>`],
    ["translated attribute", `<button aria-label={m.close()} />`],
    ["punctuation between values", `<p>{a} · {b} – {c} / {d} (…) %</p>`],
    ["whitespace", `<p>  {a}  </p>`],
    ["non-text attributes", `<a className="link" href="/cabinet" type="button" data-id="x" />`],
    ["empty alt for decorative images", `<img alt="" src={src} />`],
    ["string outside JSX", `const key = "cabinet";`],
  ])("%s", (_, code) => {
    expect(lint(code.startsWith("const") ? code : `const x = ${code};`)).toEqual([]);
  });
});
