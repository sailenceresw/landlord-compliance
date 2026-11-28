/**
 * Records a product analytics event, only when PostHog is set up. Never pass
 * names, emails or anything typed into a form: events describe what happened,
 * not who did it.
 */
export function track(event: "waitlist_joined", properties?: Record<string, string | number | boolean>) {
  if (!process.env.NEXT_PUBLIC_POSTHOG_KEY) return;
  import("posthog-js")
    .then(({ default: posthog }) => posthog.capture(event, properties))
    .catch(() => {
      // Analytics must never break the app.
    });
}
