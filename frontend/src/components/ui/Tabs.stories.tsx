import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent } from "storybook/test";

import { Tabs } from "./Tabs";

const meta = {
  title: "UI/Tabs",
  component: Tabs,
  args: {
    label: "Product sections",
    tabs: [
      { value: "details", label: "Details", content: <p>Shade, ingredients and photos.</p> },
      { value: "units", label: "My units", content: <p>Two units, one open.</p> },
      { value: "history", label: "History", content: <p>Used 12 times this month.</p> },
    ],
  },
} satisfies Meta<typeof Tabs>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Arrow keys move between tabs, and the panel follows. */
export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("tablist", { name: "Product sections" })).toBeInTheDocument();
    const details = canvas.getByRole("tab", { name: "Details" });
    await expect(details).toHaveAttribute("aria-selected", "true");
    await expect(canvas.getByRole("tabpanel")).toHaveTextContent("Shade, ingredients and photos.");

    details.focus();
    await userEvent.keyboard("{ArrowRight}");
    await expect(canvas.getByRole("tab", { name: "My units" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(canvas.getByRole("tabpanel")).toHaveTextContent("Two units, one open.");
  },
};

export const StartOnSecond: Story = { args: { defaultValue: "units" } };
