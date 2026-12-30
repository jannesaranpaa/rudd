/**
 * Design foundations: the theme tokens, rendered so they can be reviewed
 * in both themes and checked for accessibility like any other story.
 * Seeing the palette, type scale and radii side by side is how we keep
 * components "in harmony" (plan.md style guide).
 */
import type { Meta, StoryObj } from "@storybook/react-vite";

const meta = {
  title: "Foundations",
  parameters: { layout: "fullscreen" },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

const SEMANTIC = [
  ["bg", "bg-bg", "text-fg"],
  ["surface", "bg-surface", "text-fg"],
  ["accent", "bg-accent", "text-on-accent"],
  ["accent-subtle", "bg-accent-subtle", "text-on-accent-subtle"],
] as const;

const STEPS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] as const;
// Full class names, so Tailwind finds them when scanning this file.
const ACCENT = [
  "bg-accent-1",
  "bg-accent-2",
  "bg-accent-3",
  "bg-accent-4",
  "bg-accent-5",
  "bg-accent-6",
  "bg-accent-7",
  "bg-accent-8",
  "bg-accent-9",
  "bg-accent-10",
  "bg-accent-11",
  "bg-accent-12",
];
const GRAY = [
  "bg-gray-1",
  "bg-gray-2",
  "bg-gray-3",
  "bg-gray-4",
  "bg-gray-5",
  "bg-gray-6",
  "bg-gray-7",
  "bg-gray-8",
  "bg-gray-9",
  "bg-gray-10",
  "bg-gray-11",
  "bg-gray-12",
];

/** Semantic color pairs, as components use them. */
export const Colors: Story = {
  render: () => (
    <main className="flex flex-col gap-8 p-6">
      <h1 className="text-2xl">Colors</h1>
      <section className="grid grid-cols-2 gap-4">
        {SEMANTIC.map(([name, bg, fg]) => (
          <div key={name} className={`${bg} ${fg} rounded-lg border border-border p-4`}>
            <p className="text-lg">{name}</p>
            <p className="text-sm">Aa 12,50 €</p>
          </div>
        ))}
      </section>
      <section className="flex flex-col gap-2">
        <h2 className="text-xl">Scales</h2>
        {[ACCENT, GRAY].map((scale) => (
          <div key={scale[0]} className="grid grid-cols-12 gap-1" aria-hidden="true">
            {scale.map((cls, i) => (
              <div
                key={cls}
                className={`${cls} h-10 rounded-sm`}
                title={`step ${String(STEPS[i])}`}
              />
            ))}
          </div>
        ))}
      </section>
      <p className="text-fg-muted">Muted text on the page background.</p>
      <p className="text-accent-fg">Accent text, e.g. links.</p>
    </main>
  ),
};

/** The type scale: Playfair Display headings, Raleway text. */
export const Typography: Story = {
  render: () => (
    <main className="flex flex-col gap-4 p-6">
      <h1 className="text-3xl">Rudd 3xl</h1>
      <h1 className="text-2xl">Page title 2xl</h1>
      <h2 className="text-xl">Section heading xl</h2>
      <h3 className="text-lg">List title lg</h3>
      <p className="text-base">
        Body text base: the lip tint from last Tuesday, used 1250 times since 30.12.2026.
      </p>
      <p className="text-sm text-fg-muted">Small muted text sm: äöå 0123456789</p>
    </main>
  ),
};

/** Corner radii, from chips to dialogs. */
export const Radii: Story = {
  render: () => (
    <main className="flex flex-wrap gap-4 p-6">
      {["rounded-sm", "rounded-md", "rounded-lg", "rounded-xl", "rounded-full"].map((r) => (
        <div
          key={r}
          className={`${r} flex h-20 w-20 items-center justify-center border border-border-control text-sm`}
        >
          {r.replace("rounded-", "")}
        </div>
      ))}
    </main>
  ),
};
