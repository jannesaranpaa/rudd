/**
 * # AddSheet
 *
 * What the big "Add" button in the bottom bar opens: the ways to add a
 * product, in one sheet. Adding is the app's most important action, so it
 * gets the prominent button and a single, simple choice, with no menus.
 *
 * Scanning (#29) and creating products (#27) aren't built yet. They show
 * as "Coming soon" rows rather than being hidden, so the layout stays
 * stable as they arrive.
 */
import { Link } from "@tanstack/react-router";
import { PackagePlus, ScanBarcode, Search } from "lucide-react";

import { ListRow, Sheet } from "~/components/ui";
import { m } from "~/paraglide/messages";

export interface AddSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const icon = (Icon: typeof Search) => (
  <div className="flex size-12 items-center justify-center bg-accent-subtle text-on-accent-subtle">
    <Icon className="size-6" />
  </div>
);

export function AddSheet({ open, onOpenChange }: AddSheetProps) {
  const close = () => {
    onOpenChange(false);
  };
  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={m.add_title()}
      description={m.add_description()}
    >
      <div className="-mx-2">
        <ListRow
          media={icon(Search)}
          title={m.add_search()}
          subtitle={m.add_search_hint()}
          target={<Link to="/search" onClick={close} />}
          wrap
          className="px-2"
        />
        <ListRow
          media={icon(ScanBarcode)}
          title={m.add_scan()}
          subtitle={m.add_scan_hint()}
          meta={m.coming_soon()}
          wrap
          className="px-2"
        />
        <ListRow
          media={icon(PackagePlus)}
          title={m.add_new()}
          subtitle={m.add_new_hint()}
          meta={m.coming_soon()}
          wrap
          className="border-b-0 px-2"
        />
      </div>
    </Sheet>
  );
}
