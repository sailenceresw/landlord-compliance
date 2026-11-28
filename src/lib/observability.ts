/**
 * Cleans URLs before they leave the app for error tracking or analytics.
 *
 * Page URLs here can carry secrets and personal data:
 * - /invite/<token> holds a live invite token, and a signed-out visit to it
 *   lands on /login?next=<that path>;
 * - /properties/<id>/transactions/new?receipt=...&suggestion=... carries a
 *   receipt's storage path and the amounts read from it;
 * - storage object paths end with the uploaded file's name, which can hold
 *   an address ("Gas cert 12 Acacia Ave.pdf").
 * So the query string and fragment are always dropped, invite tokens and
 * storage object paths are replaced, and every UUID becomes ":id".
 */

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;
const PLACEHOLDER_ORIGIN = "https://placeholder.invalid";
const ABSOLUTE = /^[a-z][a-z0-9+.-]*:\/\//i;

/** Supabase Storage object URLs: keep the bucket, hide the object path. */
const STORAGE_OBJECT = /(\/storage\/v1\/object\/(?:sign\/|public\/|authenticated\/|info\/)?[^/]+)\/.+$/i;

function looksLikeUrl(value: string): boolean {
  return ABSOLUTE.test(value) || value.startsWith("/");
}

export function sanitizeUrl(raw: string): string {
  // Leave values that are not URLs or paths alone, such as PostHog's "$direct"
  // placeholder for "no referrer".
  if (!raw || !looksLikeUrl(raw)) return raw;
  try {
    const url = new URL(raw, PLACEHOLDER_ORIGIN);
    const path = url.pathname
      .replace(STORAGE_OBJECT, "$1/:path")
      .replace(/\/invite\/[^/]+/i, "/invite/:token")
      .replace(UUID, ":id");
    return ABSOLUTE.test(raw) ? `${url.origin}${path}` : path;
  } catch {
    return "[url removed]";
  }
}

/**
 * Returns a copy of analytics properties with every URL or path cleaned, at
 * any depth. Analytics SDKs add URLs under many names ($current_url,
 * $session_entry_pathname, $initial_person_info.u, $set_once...), so values
 * are matched by shape, not by key.
 */
export function scrubProperties<T>(value: T): T {
  if (typeof value === "string") return sanitizeUrl(value) as T;
  if (Array.isArray(value)) return value.map((v) => scrubProperties(v)) as T;
  // Only plain objects: leave Dates and class instances as they are.
  if (value && typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype) {
    const out: Record<string, unknown> = {};
    for (const [key, v] of Object.entries(value)) out[key] = scrubProperties(v);
    return out as T;
  }
  return value;
}
