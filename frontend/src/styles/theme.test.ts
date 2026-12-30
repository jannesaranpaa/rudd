/**
 * Guards the accessibility of the color tokens. The palettes are read
 * straight from theme.css, and every text/background pairing we rely on
 * must meet WCAG contrast in both themes, so a palette tweak can't silently
 * make text unreadable.
 */
import { readFileSync } from "node:fs";

import { describe, expect, test } from "vitest";

import { THEME_BACKGROUND } from "../lib/theme/theme";

const css = readFileSync("src/styles/theme.css", "utf8");

/** The `--palette-*` values declared in a theme's block. */
function palette(selector: string): Record<string, string> {
  const block = new RegExp(`${selector}\\s*\\{([^}]*)\\}`).exec(css)?.[1] ?? "";
  return Object.fromEntries(
    [...block.matchAll(/--palette-([\w-]+):\s*(#[0-9a-f]{6})/gi)].map((m) => [m[1], m[2]]),
  ) as Record<string, string>;
}

function luminance(hex: string): number {
  const channel = (i: number) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

const THEMES = {
  light: palette('\\[data-theme="light"\\]'),
  dark: palette('\\[data-theme="dark"\\]'),
};

/** [foreground, background, minimum ratio, what it's for] */
const PAIRS: [string, string, number, string][] = [
  ["gray-12", "bg", 7, "body text (AAA)"],
  ["gray-12", "gray-2", 7, "body text on a surface (AAA)"],
  ["gray-11", "bg", 4.5, "secondary text (AA)"],
  ["gray-11", "gray-2", 4.5, "secondary text on a surface (AA)"],
  ["accent-11", "bg", 4.5, "accent text and links (AA)"],
  ["accent-12", "accent-3", 4.5, "text on a tinted chip: on-accent-subtle (AA)"],
  ["on-accent", "accent-9", 4.5, "text on a primary button (AA)"],
  ["on-accent", "accent-10", 4.5, "text on a hovered primary button (AA)"],
  ["danger", "bg", 4.5, "error text (AA)"],
  ["danger", "gray-2", 4.5, "error text on a surface (AA)"],
  ["danger", "danger-subtle", 4.5, "error text on an error background (AA)"],
  ["on-danger", "danger-solid", 4.5, "text on a destructive button (AA)"],
  ["danger", "bg", 3, "error borders (WCAG 1.4.11)"],
  ["gray-9", "bg", 3, "input borders (WCAG 1.4.11)"],
  ["accent-9", "bg", 3, "focus ring (WCAG 1.4.11)"],
];

describe.each(Object.entries(THEMES))("%s theme", (name, colors) => {
  test("declares the full palette", () => {
    for (let step = 1; step <= 12; step++) {
      expect(colors[`accent-${String(step)}`], `accent-${String(step)}`).toBeDefined();
      expect(colors[`gray-${String(step)}`], `gray-${String(step)}`).toBeDefined();
    }
  });

  test.each(PAIRS)("%s on %s ≥ %s:1 (%s)", (fg, bg, min) => {
    const ratio = contrast(colors[fg] ?? "", colors[bg] ?? "");
    expect(ratio).toBeGreaterThanOrEqual(min);
  });

  test("the browser UI color matches the page background", () => {
    expect(THEME_BACKGROUND[name as keyof typeof THEME_BACKGROUND]).toBe(colors.bg);
  });
});
