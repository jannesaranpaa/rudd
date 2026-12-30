import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";

import { Button } from "./Button";
import { Dialog } from "./Dialog";

const meta = {
  title: "UI/Dialog",
  component: Dialog,
  args: {
    title: "Delete this unit?",
    description: "Its usage history stays, but you can't log new uses for it.",
    trigger: <Button variant="secondary">Delete unit</Button>,
    actions: (
      <>
        <Button variant="secondary">Cancel</Button>
        <Button variant="danger">Delete</Button>
      </>
    ),
  },
} satisfies Meta<typeof Dialog>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Opens from its trigger, traps focus inside, closes on Escape, and returns focus. */
export const Default: Story = {
  play: async ({ canvas, canvasElement }) => {
    const trigger = canvas.getByRole("button", { name: "Delete unit" });
    await userEvent.click(trigger);

    const page = within(canvasElement.ownerDocument.body);
    const dialog = await page.findByRole("dialog", { name: "Delete this unit?" });
    await expect(dialog).toHaveAccessibleDescription(
      "Its usage history stays, but you can't log new uses for it.",
    );
    await waitFor(() => expect(dialog).toContainElement(document.activeElement as HTMLElement));

    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(page.queryByRole("dialog")).toBeNull());
    await expect(trigger).toHaveFocus();
  },
};

/** Closes with the X button, whose name is translated. */
export const CloseButton: Story = {
  args: { defaultOpen: true, trigger: undefined },
  play: async ({ canvasElement }) => {
    const page = within(canvasElement.ownerDocument.body);
    await page.findByRole("dialog");
    await userEvent.click(page.getByRole("button", { name: /^(Close|Sulje)$/ }));
    await waitFor(() => expect(page.queryByRole("dialog")).toBeNull());
  },
};

export const WithoutDescription: Story = {
  args: { defaultOpen: true, trigger: undefined, description: undefined, title: "Rename look" },
};
