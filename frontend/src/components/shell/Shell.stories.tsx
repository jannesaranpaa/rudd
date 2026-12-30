import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";

import { withRouter } from "../../../.storybook/router";
import { AppShell } from "./AppShell";
import { BottomNav } from "./BottomNav";
import { Page } from "./Page";
import { SearchBar } from "./SearchBar";

const meta = {
  title: "Shell",
  decorators: [withRouter],
  parameters: { layout: "fullscreen" },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/** The whole frame: search on top, a page, navigation at the bottom. */
export const Frame: Story = {
  render: () => (
    <AppShell>
      <Page title="Cabinet">
        <p>Page content goes here.</p>
      </Page>
    </AppShell>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("search")).toBeInTheDocument();
    await expect(canvas.getByRole("main")).toContainElement(
      canvas.getByRole("heading", { level: 1, name: "Cabinet" }),
    );
    await expect(canvas.getByRole("navigation")).toBeInTheDocument();
    // The skip link targets the main content.
    await expect(
      canvas.getByRole("link", { name: /Skip to content|Siirry sisältöön/ }),
    ).toHaveAttribute("href", "#main");
  },
};

/** Five destinations, the current one marked for screen readers. */
export const Navigation: Story = {
  parameters: { router: { path: "/diary" } },
  render: () => <BottomNav />,
  play: async ({ canvas }) => {
    const nav = canvas.getByRole("navigation");
    await expect(within(nav).getAllByRole("link")).toHaveLength(4);
    await expect(within(nav).getByRole("link", { current: "page" })).toHaveTextContent(
      /Diary|Päiväkirja/,
    );
  },
};

/** The big Add button opens the ways to add a product. */
export const AddSheet: Story = {
  render: () => <BottomNav />,
  play: async ({ canvas, canvasElement }) => {
    const add = canvas.getByRole("button", { name: /^(Add|Lisää)$/ });
    await expect(add).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(add);
    const page = within(canvasElement.ownerDocument.body);
    const sheet = await page.findByRole("dialog", { name: /Add to Rudd|Lisää Ruddiin/ });
    await expect(
      within(sheet).getByRole("link", { name: /Search the catalog|Hae luettelosta/ }),
    ).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(page.queryByRole("dialog")).toBeNull());
  },
};

export const Search: Story = {
  render: () => (
    <div className="p-4">
      <SearchBar />
    </div>
  ),
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("searchbox", { name: /Search Rudd|Hae Ruddista/ }),
    ).toBeInTheDocument();
  },
};
