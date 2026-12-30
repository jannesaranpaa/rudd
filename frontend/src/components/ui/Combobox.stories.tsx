import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";

import { Combobox } from "./Combobox";
import { Field } from "./Field";

const brands = [
  { value: "1", label: "Rose & Co", description: "42 products" },
  { value: "2", label: "Rosewood Beauty", description: "18 products" },
  { value: "3", label: "Lumene", description: "120 products" },
  { value: "4", label: "Ilia", description: "35 products" },
  { value: "5", label: "Åkerblom", description: "6 products" },
];

const meta = {
  title: "UI/Combobox",
  component: Combobox,
  args: { options: brands, "aria-label": "Brand", onValueChange: fn() },
  decorators: [
    (Story) => (
      <div className="min-h-96 max-w-sm">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof Combobox>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Type to filter, arrow down, Enter to pick, all without focus leaving the input. */
export const Default: Story = {
  play: async ({ args, canvas, canvasElement }) => {
    const input = canvas.getByRole("combobox", { name: "Brand" });
    await userEvent.type(input, "rose");
    await expect(input).toHaveAttribute("aria-expanded", "true");

    const page = within(canvasElement.ownerDocument.body);
    const listbox = await page.findByRole("listbox");
    await expect(within(listbox).getAllByRole("option")).toHaveLength(2);

    await userEvent.keyboard("{ArrowDown}");
    await expect(input.getAttribute("aria-activedescendant")).toMatch(/option-1$/);
    await userEvent.keyboard("{Enter}");

    await expect(args.onValueChange).toHaveBeenLastCalledWith("2");
    await expect(input).toHaveValue("Rosewood Beauty");
    await expect(input).toHaveAttribute("aria-expanded", "false");
    await expect(input).toHaveFocus();
  },
};

/** Clicking an option picks it, and the keyboard stays on the input. */
export const PickWithPointer: Story = {
  play: async ({ args, canvas, canvasElement }) => {
    const input = canvas.getByRole("combobox", { name: "Brand" });
    await userEvent.click(input);
    const page = within(canvasElement.ownerDocument.body);
    await userEvent.click(await page.findByRole("option", { name: /Lumene/ }));
    await expect(args.onValueChange).toHaveBeenLastCalledWith("3");
    await expect(input).toHaveFocus();
  },
};

/** Escape closes the list, and a second Escape clears the text and choice. */
export const EscapeClears: Story = {
  args: { value: "4" },
  play: async ({ args, canvas }) => {
    const input = canvas.getByRole("combobox", { name: "Brand" });
    await expect(input).toHaveValue("Ilia");
    await userEvent.click(input);
    await userEvent.keyboard("{Escape}");
    await expect(input).toHaveAttribute("aria-expanded", "false");
    await userEvent.keyboard("{Escape}");
    await expect(input).toHaveValue("");
    await expect(args.onValueChange).toHaveBeenLastCalledWith(null);
  },
};

/** Nothing matches: a message, not an empty box. */
export const NoMatches: Story = {
  play: async ({ canvas, canvasElement }) => {
    await userEvent.type(canvas.getByRole("combobox"), "zzz");
    const page = within(canvasElement.ownerDocument.body);
    const empty = await page.findByText(/^(No matches|Ei osumia)$/);
    await waitFor(() => expect(empty).toBeVisible());
  },
};

/** Server search: results arrive while a spinner shows. */
export const Loading: Story = { args: { loading: true, options: [], filter: false } };

/** Inside a Field, it picks up the label and hint like any control. */
export const InField: Story = {
  render: function Render(args) {
    const [value, setValue] = useState<string | null>(null);
    return (
      <Field label="Brand" hint="Start typing to search.">
        <Combobox options={args.options} value={value} onValueChange={setValue} />
      </Field>
    );
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("combobox", { name: "Brand" })).toHaveAccessibleDescription(
      "Start typing to search.",
    );
  },
};
