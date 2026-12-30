import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, userEvent } from "storybook/test";

import { Rating } from "./Rating";

const meta = {
  title: "UI/Rating",
  component: Rating,
  args: { value: 4.5 },
} satisfies Meta<typeof Rating>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Read-only: one image, read as words in the current language. */
export const Display: Story = {
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("img", { name: /^(4\.5 out of 5 stars|4,5 tähteä viidestä)$/ }),
    ).toBeInTheDocument();
  },
};

export const NotRated: Story = { args: { value: null } };
export const Whole: Story = { args: { value: 3 } };

/** Editable: a slider in half-star steps, by keyboard, digit keys and pointer. */
export const Input: Story = {
  args: { value: null },
  render: function Render() {
    const [value, setValue] = useState<number | null>(null);
    return <Rating value={value} onValueChange={setValue} label="Your rating" />;
  },
  play: async ({ canvas }) => {
    const slider = canvas.getByRole("slider", { name: "Your rating" });
    slider.focus();
    await userEvent.keyboard("4");
    await expect(slider).toHaveAttribute("aria-valuenow", "4");
    await userEvent.keyboard("{ArrowRight}");
    await expect(slider).toHaveAttribute("aria-valuenow", "4.5");
    await userEvent.keyboard("{ArrowRight}{ArrowRight}");
    await expect(slider).toHaveAttribute("aria-valuenow", "5"); // capped at 5
    await userEvent.keyboard("{Home}");
    await expect(slider).toHaveAttribute("aria-valuenow", "0.5");

    // The left half of the third star is 2.5, the right half is 3.
    const third = slider.children[2] as HTMLElement;
    const box = third.getBoundingClientRect();
    await userEvent.pointer({
      keys: "[MouseLeft]",
      target: third,
      coords: { clientX: box.left + box.width * 0.25, clientY: box.top + box.height / 2 },
    });
    await expect(slider).toHaveAttribute("aria-valuenow", "2.5");
    await userEvent.pointer({
      keys: "[MouseLeft]",
      target: third,
      coords: { clientX: box.left + box.width * 0.75, clientY: box.top + box.height / 2 },
    });
    await expect(slider).toHaveAttribute("aria-valuenow", "3");
  },
};

export const Disabled: Story = {
  render: () => <Rating value={3.5} onValueChange={() => undefined} label="Your rating" disabled />,
};
