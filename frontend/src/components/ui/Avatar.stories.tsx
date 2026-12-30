import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor } from "storybook/test";

import { Avatar } from "./Avatar";

const meta = {
  title: "UI/Avatar",
  component: Avatar,
  args: { name: "Mari Ahonen" },
} satisfies Meta<typeof Avatar>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Initials: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("img", { name: "Mari Ahonen" })).toHaveTextContent("MA");
  },
};

/** The photo replaces the initials once it has loaded. */
export const WithImage: Story = {
  args: { src: "/logo.svg" },
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(canvasElement.querySelector("img")).not.toBeNull());
  },
};

/** A photo that fails to load keeps the initials: no broken-image icon. */
export const BrokenImage: Story = {
  args: { src: "/does-not-exist.jpg" },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("img", { name: "Mari Ahonen" })).toHaveTextContent("MA");
  },
};

export const Sizes: Story = {
  render: (args) => (
    <div className="flex items-center gap-3">
      <Avatar {...args} size="sm" />
      <Avatar {...args} size="md" />
      <Avatar {...args} size="lg" />
    </div>
  ),
};

/** Next to the name, the avatar is decorative, so the name isn't read twice. */
export const Decorative: Story = {
  render: (args) => (
    <div className="flex items-center gap-3">
      <Avatar {...args} decorative />
      <span className="font-semibold">{args.name}</span>
    </div>
  ),
};
