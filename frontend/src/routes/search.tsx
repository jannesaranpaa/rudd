/**
 * Search (`/search?q=…`): where the top bar's search field leads. Results,
 * filters and the cabinet/catalog split arrive with unified search (#37).
 * The query lives in the URL, so a search can be shared and survives
 * reloads.
 */
import { createFileRoute } from "@tanstack/react-router";
import { SearchX } from "lucide-react";

import { Page } from "~/components/shell/Page";
import { EmptyState } from "~/components/ui";
import { m } from "~/paraglide/messages";

interface SearchParams {
  q?: string;
}

export const Route = createFileRoute("/search")({
  validateSearch: (search: Record<string, unknown>): SearchParams =>
    typeof search.q === "string" && search.q.trim() !== "" ? { q: search.q.trim() } : {},
  component: SearchPage,
});

function SearchPage() {
  const { q } = Route.useSearch();
  return (
    <Page title={m.search_title()}>
      {q !== undefined && <p className="text-fg-muted">{m.search_results_for({ query: q })}</p>}
      <EmptyState
        icon={<SearchX />}
        title={m.search_coming_title()}
        description={m.search_coming_body()}
      />
    </Page>
  );
}
