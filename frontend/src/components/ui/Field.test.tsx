import { render, screen } from "@testing-library/react";
import { describe, expect, test } from "vitest";

import { Field } from "./Field";
import { Input } from "./Input";
import { TextArea } from "./TextArea";

describe("Field", () => {
  test("labels its control", () => {
    render(
      <Field label="Name">
        <Input />
      </Field>,
    );
    expect(screen.getByRole("textbox", { name: "Name" })).toBeInTheDocument();
  });

  test("describes the control with the hint, then the error, and marks it invalid", () => {
    render(
      <Field label="Name" hint="As on the package." error="Too long.">
        <Input />
      </Field>,
    );
    const input = screen.getByRole("textbox", { name: "Name" });
    expect(input).toHaveAccessibleDescription("As on the package. Too long.");
    expect(input).toHaveAttribute("aria-invalid", "true");
  });

  test("without hint or error, adds no description and isn't invalid", () => {
    render(
      <Field label="Name">
        <Input />
      </Field>,
    );
    const input = screen.getByRole("textbox");
    expect(input).not.toHaveAttribute("aria-describedby");
    expect(input).not.toHaveAttribute("aria-invalid");
  });

  test("marks required on the control, with a decorative asterisk on the label", () => {
    render(
      <Field label="Name" required>
        <TextArea />
      </Field>,
    );
    expect(screen.getByRole("textbox", { name: "Name" })).toBeRequired();
    expect(screen.getByText("*")).toHaveAttribute("aria-hidden", "true");
  });

  test("two fields get distinct ids", () => {
    render(
      <>
        <Field label="A">
          <Input />
        </Field>
        <Field label="B">
          <Input />
        </Field>
      </>,
    );
    const [a, b] = screen.getAllByRole("textbox");
    expect(a?.id).not.toBe(b?.id);
    expect(screen.getByRole("textbox", { name: "B" })).toBe(b);
  });

  test("a control outside a Field still works with its own label", () => {
    render(<Input aria-label="Search" />);
    expect(screen.getByRole("textbox", { name: "Search" })).toBeInTheDocument();
  });
});
