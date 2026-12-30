import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent } from "storybook/test";

import { Field } from "./Field";
import { PasswordInput } from "./PasswordInput";
import { m } from "~/paraglide/messages";

const meta = {
  title: "UI/PasswordInput",
  component: PasswordInput,
  args: { autoComplete: "current-password" },
  render: (args) => (
    <Field label="Password">
      <PasswordInput {...args} />
    </Field>
  ),
} satisfies Meta<typeof PasswordInput>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Empty: Story = {};

export const Shown: Story = {
  args: { defaultValue: "correct horse battery" },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: m.password_show() }));
    await expect(canvas.getByLabelText("Password")).toHaveAttribute("type", "text");
  },
};

export const WithError: Story = {
  render: (args) => (
    <Field label="Password" error="Use at least 10 characters.">
      <PasswordInput {...args} />
    </Field>
  ),
  args: { defaultValue: "short" },
};

export const Disabled: Story = { args: { disabled: true, defaultValue: "secret" } };
