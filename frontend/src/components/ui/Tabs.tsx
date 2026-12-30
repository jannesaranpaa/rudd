/**
 * # Tabs
 *
 * Switch between a few views of the **same thing** without leaving the
 * page: a product's "Details / My units / History", or the diary's
 * "Days / Looks / Routines". Keep it to two to four tabs. More is a sign the
 * content wants separate places.
 *
 * It's Radix Tabs underneath: `tablist` and `tab` roles, arrow keys move
 * between tabs, and the selected tab and its panel are linked for screen
 * readers. The tab list is a pill bar, and the selected tab is a filled pill.
 *
 * ```tsx
 * <Tabs
 *   label={m.product_sections()}
 *   tabs={[
 *     { value: "details", label: m.product_details(), content: <Details /> },
 *     { value: "units", label: m.product_my_units(), content: <Units /> },
 *   ]}
 * />
 * ```
 */
import { Tabs as RadixTabs } from "radix-ui";
import type { ReactNode } from "react";

import { cn } from "~/lib/cn";

export interface Tab {
  value: string;
  /** Translated tab label. */
  label: ReactNode;
  content: ReactNode;
  disabled?: boolean;
}

export interface TabsProps {
  tabs: readonly Tab[];
  /** Accessible name of the tab list, e.g. "Product sections". */
  label: string;
  value?: string;
  /** Initially selected tab. Defaults to the first. */
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  className?: string;
}

export function Tabs({ tabs, label, defaultValue, className, ...props }: TabsProps) {
  return (
    <RadixTabs.Root
      defaultValue={defaultValue ?? tabs[0]?.value}
      className={cn("flex flex-col gap-4", className)}
      {...props}
    >
      <RadixTabs.List
        aria-label={label}
        className="flex gap-1 self-start overflow-x-auto rounded-full border border-border p-1"
      >
        {tabs.map((tab) => (
          <RadixTabs.Trigger
            key={tab.value}
            value={tab.value}
            {...(tab.disabled !== undefined && { disabled: tab.disabled })}
            className={cn(
              "h-10 cursor-pointer rounded-full px-4 text-sm font-semibold whitespace-nowrap text-fg-muted transition-colors",
              "hover:text-fg data-[state=active]:bg-accent data-[state=active]:text-on-accent",
              "disabled:cursor-not-allowed disabled:opacity-50",
            )}
          >
            {tab.label}
          </RadixTabs.Trigger>
        ))}
      </RadixTabs.List>
      {tabs.map((tab) => (
        <RadixTabs.Content key={tab.value} value={tab.value}>
          {tab.content}
        </RadixTabs.Content>
      ))}
    </RadixTabs.Root>
  );
}
