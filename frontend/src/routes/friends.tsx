/**
 * Friends (`/friends`): people you share with. Arrives with the social
 * milestone (v0.3).
 */
import { createFileRoute } from "@tanstack/react-router";
import { Users } from "lucide-react";

import { Page } from "~/components/shell/Page";
import { EmptyState } from "~/components/ui";
import { m } from "~/paraglide/messages";

export const Route = createFileRoute("/friends")({
  component: FriendsPage,
});

function FriendsPage() {
  return (
    <Page title={m.nav_friends()}>
      <EmptyState
        icon={<Users />}
        title={m.friends_empty_title()}
        description={m.friends_empty_body()}
      />
    </Page>
  );
}
