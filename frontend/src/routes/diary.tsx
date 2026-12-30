/**
 * The diary (`/diary`): what you used each day, with looks and photos.
 * Days arrive with usage tracking (#36).
 */
import { createFileRoute } from "@tanstack/react-router";
import { CalendarDays } from "lucide-react";

import { Page } from "~/components/shell/Page";
import { EmptyState } from "~/components/ui";
import { m } from "~/paraglide/messages";

export const Route = createFileRoute("/diary")({
  component: DiaryPage,
});

function DiaryPage() {
  return (
    <Page title={m.nav_diary()}>
      <EmptyState
        icon={<CalendarDays />}
        title={m.diary_empty_title()}
        description={m.diary_empty_body()}
      />
    </Page>
  );
}
