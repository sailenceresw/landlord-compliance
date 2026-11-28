"use client";

import Link from "next/link";
import { joinWaitlist } from "@/app/actions/waitlist";
import { ActionForm } from "@/components/action-form";
import { Checkbox, Field, Input, Select, Textarea } from "@/components/ui";
import { WAITLIST_ROLES } from "@/lib/domain/waitlist";

export function WaitlistForm() {
  return (
    <ActionForm action={joinWaitlist} submitLabel="Join the pilot" pendingLabel="Sending…">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Your name" name="name">
          <Input name="name" autoComplete="name" required maxLength={120} />
        </Field>
        <Field label="Work email" name="email">
          <Input name="email" type="email" autoComplete="email" required maxLength={254} />
        </Field>
        <Field label="I am a" name="role">
          <Select name="role" required defaultValue="">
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
          <Input name="organisation" autoComplete="organization" maxLength={160} />
        </Field>
        <Field
          label="How many landlords or properties? (optional)"
          name="portfolio_size"
          help="Agents and accountants: landlords on your books. Landlords: properties you let."
        >
          <Input name="portfolio_size" type="number" inputMode="numeric" min={0} max={100000} />
        </Field>
        <Field label="Anything we should know? (optional)" name="note">
          <Textarea name="note" maxLength={1000} rows={2} />
        </Field>
      </div>
      <Checkbox name="wants_pilot" label="I'd like to try the pilot before launch" />
      {/* Honeypot: hidden from people, filled in by bots. */}
      <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
        <label htmlFor="website">Website</label>
        <input id="website" name="website" type="text" tabIndex={-1} autoComplete="off" />
      </div>
      <p className="text-xs text-zinc-500">
        We only use this to contact you about the pilot. See our{" "}
        <Link href="/privacy" className="underline">
          privacy notice
        </Link>
        .
      </p>
    </ActionForm>
  );
}
