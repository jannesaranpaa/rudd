import type { Meta, StoryObj } from "@storybook/react-vite";
import { Info } from "lucide-react";
import { expect, userEvent, waitFor, within } from "storybook/test";

import { IconButton } from "./IconButton";
import { Popover } from "./Popover";

const meta = {
  title: "UI/Popover",
  component: Popover,
  args: {
    "aria-label": "Why is this running low?",
    trigger: <IconButton label="Why is this running low?" icon={<Info />} variant="secondary" />,
    children: (
      <p className="text-sm">
        You've used this 42 times. Units like it usually last about 50 uses for you.
      </p>
    ),
  },
  decorators: [
    (Story) => (
      <div className="flex min-h-48 items-start justify-center pt-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof Popover>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas, canvasElement }) => {
    const trigger = canvas.getByRole("button", { name: "Why is this running low?" });
    await userEvent.click(trigger);
    const page = within(canvasElement.ownerDocument.body);
    // Wait out the short fade-in before checking visibility.
    const content = await page.findByText(/used this 42 times/);
    await waitFor(() => expect(content).toBeVisible());
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(page.queryByText(/used this 42 times/)).toBeNull());
    await expect(trigger).toHaveFocus();
  },
};
