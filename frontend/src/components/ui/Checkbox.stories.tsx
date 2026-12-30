import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, userEvent } from "storybook/test";

import { Checkbox } from "./Checkbox";

const meta = {
  title: "UI/Checkbox",
  component: Checkbox,
  args: { label: "Only show products expiring soon" },
} satisfies Meta<typeof Checkbox>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas }) => {
    const box = canvas.getByRole("checkbox", { name: "Only show products expiring soon" });
    await expect(box).not.toBeChecked();
    // The label is part of the target.
    await userEvent.click(canvas.getByText("Only show products expiring soon"));
    await expect(box).toBeChecked();
    await userEvent.keyboard(" ");
    await expect(box).not.toBeChecked();
  },
};
export const Checked: Story = { args: { defaultChecked: true } };
export const WithDescription: Story = {
  args: { label: "Remind me", description: "A notification a week before a product expires." },
};
export const Indeterminate: Story = { args: { label: "All lipsticks", checked: "indeterminate" } };
export const Disabled: Story = { args: { disabled: true } };

/** Controlled, as forms use it. */
export const Controlled: Story = {
  render: function Render(args) {
    const [checked, setChecked] = useState(false);
    return (
      <Checkbox
        {...args}
        checked={checked}
        onCheckedChange={(v) => {
          setChecked(v === true);
        }}
      />
    );
  },
};
