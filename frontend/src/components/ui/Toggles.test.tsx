import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, test, vi } from "vitest";

import { overwriteGetLocale } from "~/paraglide/runtime";

import { Checkbox } from "./Checkbox";
import { Spinner } from "./Spinner";
import { Switch } from "./Switch";

afterEach(() => {
  overwriteGetLocale(() => "en");
});

describe("Checkbox", () => {
  test("toggles from its label and reports the change", async () => {
    const onChange = vi.fn();
    render(<Checkbox label="Expiring soon" onCheckedChange={onChange} />);
    await userEvent.click(screen.getByText("Expiring soon"));
    expect(screen.getByRole("checkbox", { name: "Expiring soon" })).toBeChecked();
    expect(onChange).toHaveBeenCalledWith(true);
  });

  test("describes itself with the description", () => {
    render(<Checkbox label="Remind me" description="A week before expiry." />);
    expect(screen.getByRole("checkbox")).toHaveAccessibleDescription("A week before expiry.");
  });

  test("can't be toggled when disabled", async () => {
    render(<Checkbox label="Locked" disabled />);
    await userEvent.click(screen.getByText("Locked"));
    expect(screen.getByRole("checkbox")).not.toBeChecked();
  });
});

describe("Switch", () => {
  test("is a switch that toggles with the keyboard", async () => {
    render(<Switch label="Public profile" />);
    const toggle = screen.getByRole("switch", { name: "Public profile" });
    toggle.focus();
    await userEvent.keyboard(" ");
    expect(toggle).toBeChecked();
  });
});

describe("Spinner", () => {
  test("announces loading in the current language", () => {
    overwriteGetLocale(() => "fi");
    render(<Spinner />);
    expect(screen.getByRole("status")).toHaveTextContent("Ladataan…");
  });

  test("is silent when decorative", () => {
    render(<Spinner decorative />);
    expect(screen.queryByRole("status")).toBeNull();
  });
});
