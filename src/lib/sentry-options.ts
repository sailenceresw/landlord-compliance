import type { BrowserOptions, NodeOptions } from "@sentry/nextjs";
import { sanitizeUrl } from "./observability";

type Options = BrowserOptions & NodeOptions;
type BeforeSend = NonNullable<Options["beforeSend"]>;
type BeforeBreadcrumb = NonNullable<Options["beforeBreadcrumb"]>;

/** Strips anything personal or secret from an error event before it is sent. */
const beforeSend: BeforeSend = (event) => {
  if (event.request) {
    if (event.request.url) event.request.url = sanitizeUrl(event.request.url);
    delete event.request.query_string;
    delete event.request.cookies;
    delete event.request.headers;
    delete event.request.data;
  }
  delete event.user;
  return event;
};

/** Navigation and fetch breadcrumbs carry URLs; clean them too. */
const beforeBreadcrumb: BeforeBreadcrumb = (crumb) => {
  if (crumb.data) {
    for (const key of ["url", "from", "to"] as const) {
      const value = crumb.data[key];
      if (typeof value === "string") crumb.data[key] = sanitizeUrl(value);
    }
  }
  return crumb;
};

/**
 * One Sentry configuration for server and browser. Every data collection
 * category is off and every URL is cleaned (see sanitizeUrl): error reports
 * should say what broke, not whose data it was.
 */
export function sentryOptions(dsn: string): Options {
  return {
    dsn,
    environment: process.env.NEXT_PUBLIC_VERCEL_ENV ?? process.env.NODE_ENV,
    // Sentry v11 collects all of these by default; switch every one off.
    // beforeSend and beforeBreadcrumb below are a second layer.
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
      graphQL: { document: false, variables: false },
      genAI: { inputs: false, outputs: false },
    },
    // Errors only. The plan asks for error alerts, and performance traces
    // carry raw URLs and transaction names that beforeSend never sees.
    tracesSampleRate: 0,
    beforeSend,
    beforeBreadcrumb,
  };
}
