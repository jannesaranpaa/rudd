import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";

import { Button } from "./Button";
import { Field } from "./Field";
import { Input } from "./Input";
import { Sheet } from "./Sheet";

const meta = {
  title: "UI/Sheet",
  component: Sheet,
  parameters: { layout: "fullscreen" },
  args: {
    title: "Add a unit",
    description: "Velvet Rose · Lip tint",
    trigger: <Button>Add a unit</Button>,
    children: (
      <div className="flex flex-col gap-4">
        <Field label="Bought on">
          <Input type="date" />
        </Field>
        <Field label="Price" hint="Only you can see this.">
          <Input inputMode="decimal" />
        </Field>
      </div>
    ),
    actions: <Button>Add to cabinet</Button>,
  },
  decorators: [
    (Story) => (
      <div className="p-6">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof Sheet>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas, canvasElement }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Add a unit" }));
    const page = within(canvasElement.ownerDocument.body);
    const sheet = await page.findByRole("dialog", { name: "Add a unit" });
    await expect(within(sheet).getByRole("textbox", { name: "Price" })).toBeInTheDocument();

    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(page.queryByRole("dialog")).toBeNull());
  },
};

/** Long content scrolls inside the sheet. The actions stay put. */
export const LongContent: Story = {
  args: {
    defaultOpen: true,
    trigger: undefined,
    children: (
      <div className="flex flex-col gap-4">
        {Array.from({ length: 12 }, (_, i) => (
          <Field key={i} label={`Shade ${String(i + 1)}`}>
            <Input />
          </Field>
        ))}
      </div>
    ),
  },
};
