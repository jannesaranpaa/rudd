import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent } from "storybook/test";

import { CheckInbox } from "./CheckInbox";
import { m } from "~/paraglide/messages";

const meta = {
  title: "Auth/CheckInbox",
  component: CheckInbox,
  args: {
    email: "jane@example.com",
    onResend: fn(() => Promise.resolve()),
    onStartOver: fn(),
  },
} satisfies Meta<typeof CheckInbox>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas, args }) => {
    await userEvent.click(canvas.getByRole("button", { name: m.auth_resend() }));
    await expect(args.onResend).toHaveBeenCalled();
  },
};

/** A long address wraps instead of overflowing on a phone. */
export const LongAddress: Story = {
  args: { email: "jane.the-very-long-named-makeup-collector@example-mail-provider.com" },
};
