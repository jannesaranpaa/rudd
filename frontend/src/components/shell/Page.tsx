/**
 * # Page
 *
 * Every route renders its content inside a Page. It gives each screen:
 *
 * - **One `h1`** with the page's name. That's the top of the heading outline
 *   screen readers navigate by.
 * - **A document title**, "Cabinet · Rudd", shown in tabs, history and the
 *   app switcher, and announced when the page changes.
 * - **A focus target**: after the user navigates, the shell moves focus to
 *   this heading (see `AppShell`), so keyboard and screen reader users
 *   start at the new page instead of being left on the old link.
 *
 * `hideTitle` keeps the heading for assistive technology but hides it
 * visually, for screens whose visual design makes the topic obvious.
 */
import { type ReactNode, useEffect } from "react";

import { cn } from "~/lib/cn";
import { m } from "~/paraglide/messages";

export interface PageProps {
  /** Translated page name: the h1 and the document title. */
  title: string;
  hideTitle?: boolean;
  children?: ReactNode;
  className?: string;
}

export function Page({ title, hideTitle = false, children, className }: PageProps) {
  useEffect(() => {
    document.title = m.page_title({ page: title });
  }, [title]);

  return (
    <div className={cn("flex flex-col gap-6", className)}>
      <h1
        tabIndex={-1}
        data-page-title
        className={cn("text-2xl outline-none", hideTitle && "sr-only")}
      >
        {title}
      </h1>
      {children}
    </div>
  );
}
