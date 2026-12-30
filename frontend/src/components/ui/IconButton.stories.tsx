import type { Meta, StoryObj } from "@storybook/react-vite";
import { Camera, Ellipsis, X } from "lucide-react";
import { expect, fn, userEvent } from "storybook/test";

import { IconButton } from "./IconButton";

const meta = {
  title: "UI/IconButton",
  component: IconButton,
  args: { label: "Close", icon: <X />, onClick: fn() },
} satisfies Meta<typeof IconButton>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Ghost: Story = {
  play: async ({ args, canvas }) => {
    // The label is the accessible name, even though only an icon shows.
    await userEvent.click(canvas.getByRole("button", { name: "Close" }));
    await expect(args.onClick).toHaveBeenCalledOnce();
  },
};
export const Secondary: Story = {
  args: { variant: "secondary", label: "More", icon: <Ellipsis /> },
};
export const Primary: Story = {
  args: { variant: "primary", label: "Scan a barcode", icon: <Camera /> },
};
export const Small: Story = { args: { size: "sm" } };
export const Disabled: Story = { args: { disabled: true } };
