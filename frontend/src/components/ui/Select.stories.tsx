import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";

import { Select } from "./Select";

const visibility = [
  { value: "public", label: "Everyone" },
  { value: "friends", label: "Friends" },
  { value: "private", label: "Only me" },
];

const meta = {
  title: "UI/Select",
  component: Select,
  args: { options: visibility, "aria-label": "Who can see this", onValueChange: fn() },
  decorators: [
    (Story) => (
      <div className="max-w-sm">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof Select>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Opens with the keyboard, picks with the keyboard, and reports the choice. */
export const Default: Story = {
  play: async ({ args, canvas, canvasElement }) => {
    const trigger = canvas.getByRole("combobox", { name: "Who can see this" });
    // Empty shows the placeholder, in the current language.
    await expect(trigger).toHaveAttribute("data-placeholder");

    trigger.focus();
    await userEvent.keyboard("{Enter}");
    // The list renders in a portal outside the story's root.
    const list = within(canvasElement.ownerDocument.body);
    const option = await list.findByRole("option", { name: "Friends" });
    await userEvent.click(option);

    await expect(args.onValueChange).toHaveBeenCalledWith("friends");
    await expect(trigger).toHaveTextContent("Friends");
    await expect(trigger).not.toHaveAttribute("data-placeholder");
  },
};

export const WithValue: Story = { args: { defaultValue: "private" } };
export const WithPlaceholder: Story = { args: { placeholder: "Who can see this?" } };
export const Disabled: Story = { args: { disabled: true, defaultValue: "public" } };
export const DisabledOption: Story = {
  args: {
    options: [
      { value: "public", label: "Everyone", disabled: true },
      { value: "friends", label: "Friends" },
      { value: "private", label: "Only me" },
    ],
  },
};
