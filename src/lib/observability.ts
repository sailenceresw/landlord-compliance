/**
 * Cleans URLs before they leave the app for error tracking or analytics.
 *
 * Page URLs here can carry secrets and personal data:
 * - /invite/<token> holds a live invite token;
 * - /properties/<id>/transactions/new?receipt=...&suggestion=... carries a
 *   receipt's storage path and the amounts read from it;
 * - /login?next=... echoes where someone was going.
 * So the query string and fragment are always dropped, invite tokens are
 * replaced, and every UUID becomes ":id".
 */

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;
const PLACEHOLDER_ORIGIN = "https://placeholder.invalid";

export function sanitizeUrl(raw: string): string {
  const absolute = /^[a-z][a-z0-9+.-]*:\/\//i.test(raw);
  // Leave values that are not URLs or paths alone, such as PostHog's "$direct"
  // placeholder for "no referrer".
  if (!raw || (!absolute && !raw.startsWith("/"))) return raw;
  try {
    const url = new URL(raw, PLACEHOLDER_ORIGIN);
    const path = url.pathname.replace(/\/invite\/[^/]+/i, "/invite/:token").replace(UUID, ":id");
    return absolute ? `${url.origin}${path}` : path;
  } catch {
    return "[url removed]";
  }
}

/** Analytics event properties that hold a URL or path. */
const URL_PROPERTY = /(^\$?(current_url|pathname|referrer|initial_referrer|initial_current_url|prev_pageview_pathname)$)|url$/i;

/** Returns a copy of analytics properties with every URL-like value cleaned. */
export function scrubProperties<T extends Record<string, unknown>>(properties: T): T {
  const out: Record<string, unknown> = { ...properties };
  for (const [key, value] of Object.entries(out)) {
    if (typeof value === "string" && URL_PROPERTY.test(key)) out[key] = sanitizeUrl(value);
  }
  return out as T;
}
