import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent } from "storybook/test";

import { ApiError } from "~/lib/api/errors";

import { CredentialsForm } from "./CredentialsForm";
import { m } from "~/paraglide/messages";

const meta = {
  title: "Auth/CredentialsForm",
  component: CredentialsForm,
  args: { mode: "login", onSubmit: fn(() => Promise.resolve()) },
} satisfies Meta<typeof CredentialsForm>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Login: Story = {
  play: async ({ canvas, args }) => {
    await userEvent.type(canvas.getByRole("textbox", { name: m.auth_email() }), "jane@example.com");
    await userEvent.type(
      canvas.getByLabelText(m.auth_password(), { exact: false, selector: "input" }),
      "correct horse battery",
    );
    await userEvent.click(canvas.getByRole("button", { name: m.auth_login_submit() }));
    await expect(args.onSubmit).toHaveBeenCalledWith({
      email: "jane@example.com",
      password: "correct horse battery",
    });
  },
};

export const Register: Story = { args: { mode: "register" } };

export const MissingFields: Story = {
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: m.auth_login_submit() }));
    await expect(canvas.getByRole("textbox", { name: m.auth_email() })).toHaveAttribute(
      "aria-invalid",
      "true",
    );
  },
};

export const ServerFieldErrors: Story = {
  args: {
    mode: "register",
    defaultEmail: "jane@",
    onSubmit: fn(() =>
      Promise.reject(
        new ApiError("validation_failed", 422, { fields: [{ path: "email", code: "email" }] }),
      ),
    ),
  },
  play: async ({ canvas }) => {
    await userEvent.type(
      canvas.getByLabelText(m.auth_password(), { exact: false, selector: "input" }),
      "correct horse battery",
    );
    await userEvent.click(canvas.getByRole("button", { name: m.auth_register_submit() }));
    await expect(await canvas.findByText(m.validation_email())).toBeVisible();
  },
};

/** While the request is out, the button shows it's busy. */
export const Submitting: Story = {
  args: {
    defaultEmail: "jane@example.com",
    onSubmit: fn(() => new Promise<void>(() => undefined)),
  },
  play: async ({ canvas }) => {
    await userEvent.type(
      canvas.getByLabelText(m.auth_password(), { exact: false, selector: "input" }),
      "anything",
    );
    await userEvent.click(canvas.getByRole("button", { name: m.auth_login_submit() }));
    await expect(canvas.getByRole("button", { name: m.auth_login_submit() })).toBeDisabled();
  },
};
