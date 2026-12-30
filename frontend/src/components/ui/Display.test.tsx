import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, test, vi } from "vitest";

import { overwriteGetLocale } from "~/paraglide/runtime";

import { initials } from "./Avatar";
import { Chip } from "./Chip";
import { Rating, ratingText } from "./Rating";

afterEach(() => {
  overwriteGetLocale(() => "en");
});

describe("initials", () => {
  test.each([
    ["Mari Ahonen", "MA"],
    ["maria", "M"],
    ["  Anna  Liisa  Virtanen ", "AV"],
    ["Åsa Öberg", "ÅÖ"],
    ["", ""],
  ])("%s → %s", (name, expected) => {
    expect(initials(name)).toBe(expected);
  });
});

describe("ratingText", () => {
  test("reads the value in words with the locale's number format", () => {
    expect(ratingText(4.5)).toBe("4.5 out of 5 stars");
    expect(ratingText(null)).toBe("Not rated");
    overwriteGetLocale(() => "fi");
    expect(ratingText(4.5)).toBe("4,5 tähteä viidestä");
  });
});

describe("Rating input", () => {
  test("steps in halves, never below ½ or above 5", async () => {
    const onChange = vi.fn();
    render(<Rating value={0.5} onValueChange={onChange} label="Your rating" />);
    const slider = screen.getByRole("slider", { name: "Your rating" });
    slider.focus();
    await userEvent.keyboard("{ArrowLeft}");
    expect(onChange).not.toHaveBeenCalled(); // already at the minimum
    await userEvent.keyboard("{ArrowRight}");
    expect(onChange).toHaveBeenLastCalledWith(1);
    await userEvent.keyboard("{End}");
    expect(onChange).toHaveBeenLastCalledWith(5);
  });

  test("ignores input when disabled", async () => {
    const onChange = vi.fn();
    render(<Rating value={3} onValueChange={onChange} label="Your rating" disabled />);
    const slider = screen.getByRole("slider");
    expect(slider).toHaveAttribute("aria-disabled", "true");
    expect(slider).toHaveAttribute("tabindex", "-1");
    slider.focus();
    await userEvent.keyboard("5");
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe("Chip", () => {
  test("a static chip is plain text, not a control", () => {
    render(<Chip>Lip</Chip>);
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.getByText("Lip")).toBeInTheDocument();
  });
});
