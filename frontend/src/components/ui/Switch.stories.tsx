import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent } from "storybook/test";

import { Switch } from "./Switch";

const meta = {
  title: "UI/Switch",
  component: Switch,
  args: { label: "Public profile" },
  decorators: [
    (Story) => (
      <div className="max-w-md">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof Switch>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Off: Story = {
  play: async ({ canvas }) => {
    const toggle = canvas.getByRole("switch", { name: "Public profile" });
    await expect(toggle).not.toBeChecked();
    await userEvent.click(toggle);
    await expect(toggle).toBeChecked();
  },
};
export const On: Story = { args: { defaultChecked: true } };
export const WithDescription: Story = {
  args: { description: "Anyone can see your cabinet and looks." },
};
export const Disabled: Story = { args: { disabled: true } };
