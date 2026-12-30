/**
 * # CheckInbox
 *
 * What registering leads to: the account exists, and the next step is in
 * the user's email. It says where the link went, what to do with it, and
 * offers the two ways out of a dead end: a new link, or a different
 * address (for a typo).
 *
 * The heading is focused when it appears, so screen readers announce the
 * change from the form to this message.
 */
import { MailCheck } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { Button } from "~/components/ui";
import { m } from "~/paraglide/messages";

export interface CheckInboxProps {
  /** Where the link was sent. */
  email: string;
  /** Sends a new link. */
  onResend: () => Promise<void>;
  /** Goes back to the form, to fix the address. */
  onStartOver: () => void;
}

export function CheckInbox({ email, onResend, onStartOver }: CheckInboxProps) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [resending, setResending] = useState(false);

  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  return (
    <section className="flex flex-col items-start gap-4" aria-labelledby="check-inbox-title">
      <MailCheck aria-hidden className="size-12 text-accent-fg" strokeWidth={1.5} />
      <h2 id="check-inbox-title" ref={headingRef} tabIndex={-1} className="text-xl outline-none">
        {m.auth_check_inbox_title()}
      </h2>
      <p className="wrap-anywhere">{m.auth_check_inbox_body({ email })}</p>
      <p className="text-fg-muted">{m.auth_check_inbox_spam()}</p>
      <div className="flex flex-wrap gap-3">
        <Button
          variant="secondary"
          loading={resending}
          onClick={() => {
            setResending(true);
            void onResend().finally(() => {
              setResending(false);
            });
          }}
        >
          {m.auth_resend()}
        </Button>
        <Button variant="ghost" onClick={onStartOver}>
          {m.auth_start_over()}
        </Button>
      </div>
    </section>
  );
}
