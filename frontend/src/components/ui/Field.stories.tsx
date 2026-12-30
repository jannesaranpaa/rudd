import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent } from "storybook/test";

import { Field } from "./Field";
import { Input } from "./Input";
import { Select } from "./Select";
import { TextArea } from "./TextArea";

const meta = {
  title: "UI/Field",
  component: Field,
  args: { label: "Product name", children: <Input placeholder="e.g. Velvet Rose" /> },
} satisfies Meta<typeof Field>;

export default meta;
type Story = StoryObj<typeof meta>;

export const WithInput: Story = {
  play: async ({ canvas }) => {
    // Clicking the label focuses the input: they are connected.
    await userEvent.click(canvas.getByText("Product name"));
    await expect(canvas.getByRole("textbox", { name: "Product name" })).toHaveFocus();
  },
};

export const WithHint: Story = {
  args: { hint: "As printed on the package." },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("textbox")).toHaveAccessibleDescription(
      "As printed on the package.",
    );
  },
};

export const Required: Story = { args: { required: true } };

export const WithError: Story = {
  args: {
    hint: "As printed on the package.",
    error: "Enter a name of at most 200 characters.",
    children: <Input defaultValue="A name that is far too long" />,
  },
  play: async ({ canvas }) => {
    const input = canvas.getByRole("textbox");
    await expect(input).toBeInvalid();
    await expect(input).toHaveAccessibleDescription(
      "As printed on the package. Enter a name of at most 200 characters.",
    );
  },
};

export const WithTextArea: Story = {
  args: {
    label: "Ingredients (INCI)",
    hint: "Paste the list from the package or the shop's page.",
    children: <TextArea defaultValue="Aqua, Glycerin, Dimethicone, Tocopherol" />,
  },
};

export const WithSelect: Story = {
  args: {
    label: "Currency",
    children: (
      <Select
        defaultValue="EUR"
        options={[
          { value: "EUR", label: "Euro (€)" },
          { value: "SEK", label: "Swedish krona (kr)" },
        ]}
      />
    ),
  },
};

export const Disabled: Story = { args: { children: <Input disabled defaultValue="Locked" /> } };
