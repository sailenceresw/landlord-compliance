"use client";

import { useState } from "react";
import { formatUkDate } from "@/lib/domain/dates";
import type { PostcodeLookup, RegistrationWindow } from "@/lib/domain/regions";
import { Button, Input } from "./ui";

type Result = (PostcodeLookup & { window?: RegistrationWindow | null }) | null;

const reasons = {
  invalid: "That does not look like a UK postcode.",
  not_found: "We could not find that postcode.",
  unavailable: "The postcode service is not responding. Try again in a minute.",
};

/** Public deadline checker on the landing page. */
export function PostcodeChecker() {
  const [result, setResult] = useState<Result>(null);
  const [busy, setBusy] = useState(false);

  async function check(formData: FormData) {
    setBusy(true);
    try {
      const res = await fetch(`/api/postcode?q=${encodeURIComponent(String(formData.get("postcode") ?? ""))}`);
      setResult(await res.json());
    } catch {
      setResult({ ok: false, reason: "unavailable" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <form action={check} className="flex gap-2">
        <label htmlFor="postcode" className="sr-only">
          Property postcode
        </label>
        <Input name="postcode" placeholder="Property postcode, e.g. B1 1AA" required autoComplete="postal-code" />
        <Button type="submit" disabled={busy}>
          {busy ? "Checking…" : "Check"}
        </Button>
      </form>
      <div aria-live="polite">
        {result && !result.ok ? <p className="text-sm text-red-700">{reasons[result.reason]}</p> : null}
        {result?.ok && !result.region ? (
          <p className="text-sm text-zinc-700">
            {result.postcode} is in {result.country}. The Register your rental property service covers England only.
          </p>
        ) : null}
        {result?.ok && result.region ? (
          <div className="rounded-md bg-white p-4 text-sm ring-1 ring-zinc-200">
            <p className="font-medium">
              {result.postcode} is in {result.region.name}.
            </p>
            <p className="mt-1 text-zinc-700">
              Registration opens {formatUkDate(result.region.opensOn)}. Deadline{" "}
              <strong>{formatUkDate(result.region.deadline)}</strong>
              {result.window?.phase === "overdue" ? " (passed)" : null}
              {result.window && result.window.phase !== "overdue"
                ? `, ${result.window.daysUntilDeadline} days from today`
                : null}
              .
            </p>
          </div>
        ) : null}
      </div>
    </div>
  );
}
