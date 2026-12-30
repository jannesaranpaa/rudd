import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";

import { notify } from "~/lib/notify/notify";

import { Button } from "./Button";
import { Toaster } from "./Toaster";

const undo = fn();

const meta = {
  title: "UI/Toaster",
  component: Toaster,
  parameters: { layout: "fullscreen" },
  decorators: [
    (Story) => {
      notify.clear();
      return (
        <div className="flex min-h-96 flex-wrap content-start gap-3 p-6">
          <Button onClick={() => notify.success("Added Velvet Rose to your cabinet")}>
            Success
          </Button>
          <Button
            variant="secondary"
            onClick={() =>
              notify.error("Couldn't save. Check your connection and try again.", {
                description: "Reference: 3f1c2a",
              })
            }
          >
            Error
          </Button>
          <Button
            variant="ghost"
            onClick={() =>
              notify.info("Marked as used today", { action: { label: "Undo", onSelect: undo } })
            }
          >
            With action
          </Button>
          <Story />
        </div>
      );
    },
  ],
} satisfies Meta<typeof Toaster>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Each kind of notification, with its message, description and action. */
export const Default: Story = {
  play: async ({ canvas, canvasElement }) => {
    const page = within(canvasElement.ownerDocument.body);

    await userEvent.click(canvas.getByRole("button", { name: "Error" }));
    // Wait out the short pop-in before checking visibility.
    const message = await page.findByText("Couldn't save. Check your connection and try again.");
    await waitFor(() => expect(message).toBeVisible());
    await expect(page.getByText("Reference: 3f1c2a")).toBeVisible();

    await userEvent.click(canvas.getByRole("button", { name: "With action" }));
    await userEvent.click(await page.findByRole("button", { name: "Undo" }));
    await expect(undo).toHaveBeenCalledOnce();

    // Dismissing removes the toast, and its notification from the store.
    const dismiss = page.getAllByRole("button", { name: /^(Dismiss|Ohita)$/ })[0];
    if (dismiss) await userEvent.click(dismiss);
    await waitFor(() =>
      expect(page.queryByText("Couldn't save. Check your connection and try again.")).toBeNull(),
    );
  },
};
