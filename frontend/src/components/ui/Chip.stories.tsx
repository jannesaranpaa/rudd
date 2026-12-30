import type { Meta, StoryObj } from "@storybook/react-vite";
import { Sparkles } from "lucide-react";
import { useState } from "react";
import { expect, fn, userEvent } from "storybook/test";

import { Chip } from "./Chip";

const meta = {
  title: "UI/Chip",
  component: Chip,
  args: { children: "Lip" },
} satisfies Meta<typeof Chip>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Static: Story = {};
export const WithIcon: Story = { args: { icon: <Sparkles />, children: "New" } };

/** A toggle: pressed state is announced, and selected chips are filled. */
export const Selectable: Story = {
  render: function Render() {
    const [selected, setSelected] = useState(false);
    return (
      <Chip selected={selected} onSelectedChange={setSelected}>
        Expiring soon
      </Chip>
    );
  },
  play: async ({ canvas }) => {
    const chip = canvas.getByRole("button", { name: "Expiring soon" });
    await expect(chip).toHaveAttribute("aria-pressed", "false");
    await userEvent.click(chip);
    await expect(chip).toHaveAttribute("aria-pressed", "true");
  },
};

/** The remove button is named after the chip, e.g. "Remove Glycerin". */
export const Removable: Story = {
  args: { children: "Glycerin", onRemove: fn() },
  play: async ({ args, canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: /^(Remove|Poista) Glycerin$/ }));
    await expect(args.onRemove).toHaveBeenCalledOnce();
  },
};

/** A row of filter chips, as under the search bar. */
export const FilterRow: Story = {
  render: function Render() {
    const [on, setOn] = useState<string[]>(["Lip"]);
    const toggle = (name: string) => {
      setOn((current) =>
        current.includes(name) ? current.filter((n) => n !== name) : [...current, name],
      );
    };
    return (
      <div className="flex flex-wrap gap-2">
        {["Lip", "Eye", "Face", "Skincare", "Expiring soon"].map((name) => (
          <Chip
            key={name}
            selected={on.includes(name)}
            onSelectedChange={() => {
              toggle(name);
            }}
          >
            {name}
          </Chip>
        ))}
      </div>
    );
  },
};
