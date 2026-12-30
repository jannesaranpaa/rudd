/* eslint-disable jsx-a11y-x/anchor-has-content --
 * ListRow fills its `target` with the title through Radix Slot, so these
 * empty-looking anchors do have content (and the play functions assert the
 * accessible name). In app code the target is TanStack Router's <Link>. */
import type { Meta, StoryObj } from "@storybook/react-vite";
import { Check, Palette } from "lucide-react";
import { expect, fn, userEvent } from "storybook/test";

import { Avatar } from "./Avatar";
import { IconButton } from "./IconButton";
import { ListRow } from "./ListRow";

const used = fn();

const meta = {
  title: "UI/ListRow",
  component: ListRow,
  args: {
    title: "Velvet Rose",
    subtitle: "Lip tint · Rose & Co",
    meta: "3 days ago",
    media: (
      <div className="flex size-12 items-center justify-center bg-accent-subtle text-on-accent-subtle">
        <Palette />
      </div>
    ),
    target: <a href="#product" />,
  },
  decorators: [
    (Story) => (
      <div className="max-w-xl">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof ListRow>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The whole row is one link named by its title. */
export const Default: Story = {
  play: async ({ canvas }) => {
    const link = canvas.getByRole("link", { name: "Velvet Rose" });
    await expect(link).toHaveAttribute("href", "#product");
  },
};

/** A trailing action is its own button, not nested inside the link. */
export const WithAction: Story = {
  args: {
    trailing: <IconButton label="Used today" icon={<Check />} variant="secondary" onClick={used} />,
  },
  play: async ({ canvas }) => {
    const action = canvas.getByRole("button", { name: "Used today" });
    await expect(canvas.getByRole("link")).not.toContainElement(action);
    await userEvent.click(action);
    await expect(used).toHaveBeenCalledOnce();
  },
};

/** Without a target the row is plain text: no link, no hover. */
export const NotInteractive: Story = {
  render: (args) => <ListRow title={args.title} subtitle={args.subtitle} meta={args.meta} />,
};

/** A cabinet-style list: rows separated by dividers, not cards. */
export const List: Story = {
  render: () => (
    <div>
      <ListRow
        title="Velvet Rose"
        subtitle="Lip tint · Rose & Co"
        meta="3 days ago"
        target={<a href="#1" />}
      />
      <ListRow
        title="Dewy Skin Primer"
        subtitle="Primer · Lumene"
        meta="Today"
        target={<a href="#2" />}
      />
      <ListRow
        title="Mari Ahonen"
        subtitle="12 products in common"
        media={<Avatar name="Mari Ahonen" decorative />}
        target={<a href="#3" />}
      />
    </div>
  ),
};
