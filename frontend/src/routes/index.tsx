/**
 * The cabinet (`/`): the products you own. It's Rudd's home screen. The
 * list arrives with collections (#31, #32). Until then, and for new users
 * afterwards, it's the empty state with the one action that starts
 * everything: adding a product.
 */
import { createFileRoute, Link } from "@tanstack/react-router";
import { Plus, Sparkles } from "lucide-react";

import { Page } from "~/components/shell/Page";
import { Button, EmptyState } from "~/components/ui";
import { m } from "~/paraglide/messages";

export const Route = createFileRoute("/")({
  component: CabinetPage,
});

function CabinetPage() {
  return (
    <Page title={m.nav_cabinet()}>
      <EmptyState
        icon={<Sparkles />}
        title={m.cabinet_empty_title()}
        description={m.cabinet_empty_body()}
        action={
          <Button asChild>
            <Link to="/search">
              <Plus aria-hidden />
              {m.cabinet_empty_action()}
            </Link>
          </Button>
        }
      />
    </Page>
  );
}
