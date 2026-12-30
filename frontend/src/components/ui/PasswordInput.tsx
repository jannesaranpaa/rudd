/**
 * # PasswordInput
 *
 * A password field with a show/hide button. Typing a long password on a
 * phone keyboard is error prone, and being able to check it beats a second
 * "repeat password" field (which only proves you made the same typo twice).
 *
 * - Hidden by default. The toggle is a real button with a translated name
 *   ("Show password" / "Hide password") and `aria-pressed`, so screen
 *   readers announce its state.
 * - Pass `autoComplete="current-password"` on sign-in forms and
 *   `"new-password"` on registration, so password managers fill or suggest
 *   the right thing.
 * - Inside a {@link Field}, it picks up the label, hint and error wiring
 *   like {@link Input}.
 */
import { Eye, EyeOff } from "lucide-react";
import { useState } from "react";

import { cn } from "~/lib/cn";
import { m } from "~/paraglide/messages";

import { IconButton } from "./IconButton";
import { Input, type InputProps } from "./Input";

export type PasswordInputProps = Omit<InputProps, "type">;

export function PasswordInput({ className, ...props }: PasswordInputProps) {
  const [visible, setVisible] = useState(false);
  return (
    <div className={cn("relative", className)}>
      <Input
        type={visible ? "text" : "password"}
        // Never autocapitalize or autocorrect a password, even when shown.
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        className="pe-14"
        {...props}
      />
      <IconButton
        type="button"
        size="sm"
        label={visible ? m.password_hide() : m.password_show()}
        aria-pressed={visible}
        icon={visible ? <EyeOff /> : <Eye />}
        onClick={() => {
          setVisible((v) => !v);
        }}
        disabled={props.disabled}
        className="absolute end-1 top-1"
      />
    </div>
  );
}
