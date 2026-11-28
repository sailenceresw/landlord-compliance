"use client";

import Link from "next/link";
import { useActionState, useEffect, useRef } from "react";
import { joinWaitlist, type WaitlistState } from "@/app/actions/waitlist";
import { SubmitButton } from "@/components/action-form";
import { Checkbox, Field, Input, Select, Textarea } from "@/components/ui";
import { HONEYPOT_FIELD, WAITLIST_ROLES } from "@/lib/domain/waitlist";
import { track } from "@/lib/track";

export function WaitlistForm() {
  const [state, formAction] = useActionState<WaitlistState, FormData>(joinWaitlist, undefined);
  // React resets a form after its action runs. On an error the action sends
  // back what was typed, and these become the defaults the reset restores, so
  // nobody has to retype a seven-field form. A <select> only takes its default
  // when it mounts, so the form is re-mounted (via key) whenever the refill
  // values change; otherwise the role would reset to blank.
  const v = state?.values ?? {};
  const formKey = JSON.stringify(v);

  // The re-mount drops focus to the page. Move it to the outcome instead, so
  // keyboard and screen-reader users hear what happened and stay in the form.
  const outcomeRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (state?.error || state?.message) outcomeRef.current?.focus();
    // Only genuinely new sign-ups count; bots and repeats see the same message.
    if (state?.joined) track("waitlist_joined");
  }, [state]);

  return (
    <form key={formKey} action={formAction} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Your name" name="name">
          <Input name="name" autoComplete="name" required maxLength={120} defaultValue={v.name} />
        </Field>
        <Field label="Work email" name="email">
          <Input name="email" type="email" autoComplete="email" required maxLength={254} defaultValue={v.email} />
        </Field>
        <Field label="I am a" name="role">
          <Select name="role" required defaultValue={v.role ?? ""}>
            <option value="" disabled>
              Choose one
            </option>
            {Object.entries(WAITLIST_ROLES).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Agency or firm (optional)" name="organisation">
          <Input name="organisation" autoComplete="organization" maxLength={160} defaultValue={v.organisation} />
        </Field>
        <Field
          label="How many landlords or properties? (optional)"
          name="portfolio_size"
          help="Agents and accountants: landlords on your books. Landlords: properties you let."
        >
          <Input
            name="portfolio_size"
            type="number"
            inputMode="numeric"
            min={0}
            max={100000}
            step={1}
            defaultValue={v.portfolio_size}
          />
        </Field>
        <Field label="Anything we should know? (optional)" name="note">
          <Textarea name="note" maxLength={1000} rows={2} defaultValue={v.note} />
        </Field>
      </div>
      <Checkbox
        name="wants_pilot"
        label="I'd like to try the pilot before launch"
        defaultChecked={v.wants_pilot === "on"}
      />
      {/* Honeypot: hidden from people and screen readers, filled in by bots. */}
      <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
        <label htmlFor={HONEYPOT_FIELD}>Leave this field empty</label>
        <input id={HONEYPOT_FIELD} name={HONEYPOT_FIELD} type="text" tabIndex={-1} autoComplete="off" />
      </div>

      {state?.error ? (
        <p
          ref={outcomeRef}
          tabIndex={-1}
          role="alert"
          className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-800 focus:outline-none"
        >
          {state.error}
        </p>
      ) : null}
      {state?.message ? (
        <p
          ref={outcomeRef}
          tabIndex={-1}
          role="status"
          className="rounded-md bg-emerald-50 px-3 py-2 text-sm text-emerald-800 focus:outline-none"
        >
          {state.message}
        </p>
      ) : null}

      <SubmitButton label="Join the pilot" pendingLabel="Sending…" />
      <p className="text-xs text-zinc-500">
        We only use this to contact you about the pilot. See our{" "}
        <Link href="/privacy" className="underline">
          privacy notice
        </Link>
        .
      </p>
    </form>
  );
}
