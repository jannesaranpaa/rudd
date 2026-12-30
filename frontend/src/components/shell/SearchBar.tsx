/**
 * # SearchBar
 *
 * The one search field for everything in Rudd: products, brands,
 * ingredients, your cabinet and looks (docs/architecture.md §5.4). It
 * lives in the top bar on every screen, so searching is never more than a
 * tap away.
 *
 * It's a real `role="search"` form, so screen readers list it as a
 * landmark. Submitting goes to `/search?q=…`. Filters and live results come
 * with unified search (#37). For now this is the entry point.
 */
import { useNavigate, useSearch } from "@tanstack/react-router";
import { Search } from "lucide-react";
import { useId, useState } from "react";

import { m } from "~/paraglide/messages";

export function SearchBar() {
  const navigate = useNavigate();
  // Keep the field in sync with the URL when already on the search page.
  const current = useSearch({ strict: false, select: (search) => search.q });
  const [query, setQuery] = useState(current ?? "");
  const id = useId();

  return (
    <form
      role="search"
      onSubmit={(event) => {
        event.preventDefault();
        const q = query.trim();
        void navigate({ to: "/search", search: q ? { q } : {} });
      }}
      className="relative flex-1"
    >
      <label htmlFor={id} className="sr-only">
        {m.search_label()}
      </label>
      <Search
        aria-hidden
        className="pointer-events-none absolute start-4 top-1/2 size-5 -translate-y-1/2 text-fg-muted"
      />
      <input
        id={id}
        type="search"
        enterKeyHint="search"
        value={query}
        onChange={(event) => {
          setQuery(event.target.value);
        }}
        placeholder={m.search_placeholder()}
        className="h-12 w-full rounded-full border border-border-control bg-surface ps-12 pe-4 text-base text-fg placeholder:text-fg-muted"
      />
    </form>
  );
}
