import type { Instrumentation } from "next";

/**
 * Server-side error tracking with Sentry, only when NEXT_PUBLIC_SENTRY_DSN is
 * set. The SDK is imported lazily, so without a DSN it is never loaded.
 */
const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN;

export async function register() {
  if (!dsn) return;
  const [Sentry, { sentryOptions }] = await Promise.all([import("@sentry/nextjs"), import("@/lib/sentry-options")]);
  Sentry.init(sentryOptions(dsn));
}

export const onRequestError: Instrumentation.onRequestError = async (error, request, context) => {
  if (!dsn) return;
  const Sentry = await import("@sentry/nextjs");
  Sentry.captureRequestError(error, request, context);
};
