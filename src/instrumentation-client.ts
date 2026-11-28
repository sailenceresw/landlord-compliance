/**
 * Browser-side error tracking (Sentry) and analytics (PostHog). Each runs only
 * when its key is set, and each SDK is imported lazily, so without keys
 * nothing extra is downloaded.
 *
 * PostHog is set up so no cookie banner is needed and the privacy notice stays
 * true: EU servers, in-memory storage only (no cookies or local storage), no
 * person profiles, no session recording, no autocapture of clicks or inputs,
 * no remote config, and every URL cleaned before sending. The cost: a visitor is a new anonymous
 * visitor on each full page load, so funnels follow in-app navigation.
 */

const sentryDsn = process.env.NEXT_PUBLIC_SENTRY_DSN;
const posthogKey = process.env.NEXT_PUBLIC_POSTHOG_KEY;
const posthogHost = process.env.NEXT_PUBLIC_POSTHOG_HOST || "https://eu.i.posthog.com";

if (sentryDsn) {
  Promise.all([import("@sentry/nextjs"), import("@/lib/sentry-options")])
    .then(([Sentry, { sentryOptions }]) => Sentry.init(sentryOptions(sentryDsn)))
    .catch(() => {
      // Monitoring must never break the app.
    });
}

if (posthogKey) {
  Promise.all([import("posthog-js"), import("@/lib/observability")])
    .then(([{ default: posthog }, { scrubProperties }]) => {
      posthog.init(posthogKey, {
        api_host: posthogHost,
        persistence: "memory",
        person_profiles: "never",
        capture_pageview: "history_change",
        capture_pageleave: false,
        autocapture: false,
        disable_session_recording: true,
        disable_surveys: true,
        // No feature flags or remote config: saves a request, and means
        // recording or autocapture cannot be switched on from the PostHog
        // dashboard without a code change, so the privacy notice stays true.
        advanced_disable_flags: true,
        // URLs hide under many keys ($current_url, $session_entry_pathname,
        // $initial_person_info.u, $set_once...), so clean every URL-shaped
        // value in the parts of the event that are sent.
        before_send: (event) =>
          event
            ? {
                ...event,
                properties: scrubProperties(event.properties),
                $set: scrubProperties(event.$set),
                $set_once: scrubProperties(event.$set_once),
              }
            : event,
      });
    })
    .catch(() => {
      // Analytics must never break the app.
    });
}
