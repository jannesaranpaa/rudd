import type { Meta, StoryObj } from "@storybook/react-vite";

import { Skeleton, SkeletonRow } from "./Skeleton";

const meta = {
  title: "UI/Skeleton",
  component: Skeleton,
  args: { className: "h-6 w-48" },
} satisfies Meta<typeof Skeleton>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Block: Story = {};

/** A list loading: the region is busy, the placeholders are hidden. */
export const LoadingList: Story = {
  render: () => (
    <div aria-busy="true" aria-label="Search results" role="region" className="max-w-xl">
      <SkeletonRow />
      <SkeletonRow />
      <SkeletonRow />
    </div>
  ),
};
