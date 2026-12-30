/**
 * Lint rules that enforce "never hardcode a user-visible string"
 * (CLAUDE.md, docs/architecture.md §5.6).
 *
 * Every text a user sees or hears must come from a Paraglide translation
 * key, so it exists in both English and Finnish. These rules catch the
 * three ways a literal sneaks into JSX:
 *
 * 1. Text between tags:                   <p>Hello</p>
 * 2. A string expression between tags:    <p>{"Hello"}</p> or <p>{`Hello`}</p>
 * 3. Text-bearing attributes:             <img alt="Lipstick" />, aria-label, title, placeholder…
 *
 * Punctuation and symbols that read the same in every language (·, –, /, %,
 * …) are allowed as text. Ordinary attributes like `className`, `type` or
 * `href` aren't text and are unaffected.
 *
 * The rules are written as `no-restricted-syntax` selectors rather than
 * taken from a plugin, so they don't depend on a third-party plugin's ESLint
 * support, and `eslint.i18n.test.ts` checks them directly.
 */

/** Characters that may appear as JSX text without translation. */
const ALLOWED_TEXT = String.raw`[\s·•–—\-/|:;,.()\[\]…%+×*#&!?]*`;

/** Attributes whose values are read or announced to users. */
export const TEXT_ATTRIBUTES = [
  "alt",
  "aria-label",
  "aria-description",
  "aria-placeholder",
  "aria-roledescription",
  "aria-valuetext",
  "label",
  "placeholder",
  "title",
];

const attributeNames = `/^(${TEXT_ATTRIBUTES.join("|")})$/`;
const message =
  "User-visible text must come from a translation key (Paraglide `m.…()`), not a literal. See CLAUDE.md › Frontend rules.";

/** The `no-restricted-syntax` entries. Spread them into a rule config. */
export const i18nRestrictions = [
  {
    selector: `JSXText[value=/[^${ALLOWED_TEXT.slice(1, -2)}]/]`,
    message,
  },
  {
    selector: "JSXElement > JSXExpressionContainer > Literal[value=/\\S/]",
    message,
  },
  {
    selector: "JSXFragment > JSXExpressionContainer > Literal[value=/\\S/]",
    message,
  },
  {
    selector: "JSXElement > JSXExpressionContainer > TemplateLiteral",
    message,
  },
  {
    // A blank value is allowed: `alt=""` correctly marks decorative images.
    selector: `JSXAttribute[name.name=${attributeNames}] > Literal[value=/\\S/]`,
    message,
  },
  {
    selector: `JSXAttribute[name.name=${attributeNames}] > JSXExpressionContainer > Literal[value=/\\S/]`,
    message,
  },
  {
    selector: `JSXAttribute[name.name=${attributeNames}] > JSXExpressionContainer > TemplateLiteral`,
    message,
  },
];
