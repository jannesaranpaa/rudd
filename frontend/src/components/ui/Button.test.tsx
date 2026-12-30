import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, test, vi } from "vitest";

import { Button } from "./Button";
import { IconButton } from "./IconButton";

describe("Button", () => {
  test("is a non-submitting button by default", async () => {
    const onClick = vi.fn();
    render(<Button onClick={onClick}>Save</Button>);
    const button = screen.getByRole("button", { name: "Save" });
    expect(button).toHaveAttribute("type", "button");
    await userEvent.click(button);
    expect(onClick).toHaveBeenCalledOnce();
  });

  test("can submit a form when asked", () => {
    render(<Button type="submit">Save</Button>);
    expect(screen.getByRole("button")).toHaveAttribute("type", "submit");
  });

  test("while loading: busy, disabled, label kept, not announced twice", async () => {
    const onClick = vi.fn();
    render(
      <Button loading onClick={onClick}>
        Save
      </Button>,
    );
    const button = screen.getByRole("button", { name: "Save" });
    expect(button).toHaveAttribute("aria-busy", "true");
    expect(button).toBeDisabled();
    // The decorative spinner adds no second "Loading…" status.
    expect(screen.queryByRole("status")).toBeNull();
    await userEvent.click(button);
    expect(onClick).not.toHaveBeenCalled();
  });

  test("asChild renders the child element with button styling", () => {
    render(
      <Button asChild variant="secondary">
        <a href="/cabinet">Cabinet</a>
      </Button>,
    );
    const link = screen.getByRole("link", { name: "Cabinet" });
    expect(link).toHaveAttribute("href", "/cabinet");
    expect(link.className).toContain("rounded-full");
  });

  test("className overrides defaults without conflicts", () => {
    render(<Button className="px-2">Tight</Button>);
    const classes = screen.getByRole("button").className.split(" ");
    expect(classes).toContain("px-2");
    expect(classes).not.toContain("px-6");
  });
});

describe("IconButton", () => {
  test("uses its label as the accessible name and tooltip, hiding the icon", () => {
    render(<IconButton label="Close" icon={<svg data-testid="icon" />} />);
    const button = screen.getByRole("button", { name: "Close" });
    expect(button).toHaveAttribute("title", "Close");
    expect(screen.getByTestId("icon").parentElement).toHaveAttribute("aria-hidden", "true");
  });
});
