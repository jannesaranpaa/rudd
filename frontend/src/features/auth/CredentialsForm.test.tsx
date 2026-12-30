import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, test, vi } from "vitest";

import { ApiError } from "~/lib/api/errors";

import { CredentialsForm } from "./CredentialsForm";

async function fill(email: string, password: string) {
  if (email) await userEvent.type(screen.getByLabelText(/Email/), email);
  if (password) await userEvent.type(screen.getByLabelText(/Password/), password);
}

describe("CredentialsForm", () => {
  test("signs in with the email and password, for password managers too", async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(<CredentialsForm mode="login" onSubmit={onSubmit} />);

    expect(screen.getByLabelText(/Email/)).toHaveAttribute("autocomplete", "email");
    expect(screen.getByLabelText(/Password/)).toHaveAttribute("autocomplete", "current-password");
    await fill("jane@example.com", "anything");
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));

    expect(onSubmit).toHaveBeenCalledWith({ email: "jane@example.com", password: "anything" });
  });

  test("checks required fields before sending anything", async () => {
    const onSubmit = vi.fn();
    render(<CredentialsForm mode="login" onSubmit={onSubmit} />);
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));

    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByLabelText(/Email/)).toHaveAccessibleDescription("This is required.");
    expect(screen.getByLabelText(/Password/)).toHaveAttribute("aria-invalid", "true");
  });

  test("a new password must be long enough, and says so up front", async () => {
    const onSubmit = vi.fn();
    render(<CredentialsForm mode="register" onSubmit={onSubmit} />);
    const password = screen.getByLabelText(/Password/);
    expect(password).toHaveAttribute("autocomplete", "new-password");
    expect(password).toHaveAccessibleDescription(/At least 10 characters/);

    await fill("jane@example.com", "short");
    await userEvent.click(screen.getByRole("button", { name: "Create account" }));
    expect(onSubmit).not.toHaveBeenCalled();
    expect(password).toHaveAccessibleDescription(/Use at least 10 characters\./);
  });

  test("shows the server's field errors on the fields", async () => {
    const onSubmit = vi.fn().mockRejectedValue(
      new ApiError("validation_failed", 422, {
        fields: [{ path: "email", code: "email" }],
      }),
    );
    render(<CredentialsForm mode="register" onSubmit={onSubmit} />);
    await fill("jane@", "long enough password");
    await userEvent.click(screen.getByRole("button", { name: "Create account" }));

    expect(await screen.findByText("Enter a valid email address.")).toBeInTheDocument();
    expect(screen.getByLabelText(/Email/)).toHaveAttribute("aria-invalid", "true");
  });

  test("other server errors leave the fields alone (the caller reports them)", async () => {
    const onSubmit = vi.fn().mockRejectedValue(new ApiError("auth.invalid_credentials", 401));
    render(<CredentialsForm mode="login" onSubmit={onSubmit} />);
    await fill("jane@example.com", "wrong");
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));

    expect(onSubmit).toHaveBeenCalled();
    expect(screen.getByLabelText(/Email/)).not.toHaveAttribute("aria-invalid");
  });
});
