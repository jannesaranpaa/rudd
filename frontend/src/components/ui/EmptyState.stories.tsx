import type { Meta, StoryObj } from "@storybook/react-vite";
import { Plus, SearchX, Sparkles } from "lucide-react";
import { expect } from "storybook/test";

import { Button } from "./Button";
import { EmptyState } from "./EmptyState";

const meta = {
  title: "UI/EmptyState",
  component: EmptyState,
  args: {
    icon: <Sparkles />,
    title: "Your cabinet is empty",
    description: "Add the products you own to track when you use them and when they run out.",
    action: <Button icon={<Plus />}>Add your first product</Button>,
  },
} satisfies Meta<typeof EmptyState>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("heading", { name: "Your cabinet is empty" }),
    ).toBeInTheDocument();
    await expect(
      canvas.getByRole("button", { name: "Add your first product" }),
    ).toBeInTheDocument();
  },
};

export const NoResults: Story = {
  args: {
    icon: <SearchX />,
    title: "Nothing matches “rose blush”",
    description: "Try fewer words, or search the catalog.",
    action: <Button variant="secondary">Search the catalog</Button>,
  },
};
