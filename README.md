# LetReady

Landlord registration and compliance for England. LetReady gets private landlords onto the government's new Register your rental property service before their regional deadline, keeps gas, electrical and EPC certificates in date, and keeps rental income and expenses ready for Making Tax Digital.

It is sold first to letting agents and small accountants, who manage many landlords at once, with a cheap self-serve plan for landlords. "LetReady" is a working title.

[![CI](https://github.com/sailenceresw/landlord-compliance/actions/workflows/ci.yml/badge.svg)](https://github.com/sailenceresw/landlord-compliance/actions/workflows/ci.yml)

## Why now

Every private landlord in England must register each let property, region by region, between 15 December 2026 and 14 November 2027. West Midlands goes first, with a deadline of 14 March 2027. Not registering risks a fine. Letting agents can enter details for a landlord, but the landlord stays responsible and submits.

## What it does

| Feature | What the user gets |
| --- | --- |
| Registration wizard | Postcode in, region, opening date and deadline out. A checklist of every field the register asks for, and a printable data pack to copy into GOV.UK. |
| Certificate vault | Upload a photo or PDF of a gas safety record, EICR or EPC. Claude reads the type and dates, a person confirms, and reminders go out 60, 30 and 7 days before expiry. |
| Compliance score | One score and status per property: registered or not, certificates in date, EPC at band E or better. |
| Receipts and income | Snap a receipt; Claude suggests the amount and HMRC property category. Totals roll up by MTD quarter and export as CSV. |
| Agent workspace | Landlords grouped by regional deadline, bulk chase emails (one per landlord per day), landlord invites, and an audit log of every change and document view. |

AI output is always a suggestion. Nothing the model reads counts towards compliance until someone confirms it, and the original file is always kept.

## Stack

| Layer | Choice |
| --- | --- |
| App | Next.js 16 (App Router, Cache Components, Partial Prerendering), React 19, TypeScript, Tailwind CSS 4 |
| Data | Supabase Postgres with row-level security, Supabase Auth (magic link and Google), private Supabase Storage |
| AI | Claude API vision with structured JSON output (`@anthropic-ai/sdk`) |
| Jobs | Vercel Cron calling `/api/cron/reminders` daily |
| Email | Resend (logs instead of sending when no key is set) |
| Billing | Stripe Checkout and webhooks |
| Postcodes | postcodes.io (free ONS data, no key) |
| Quality | Vitest, SQL row-level security tests on Postgres 16, GitHub Actions |

## How access works

Every row belongs to one organisation (a letting agent, an accountant, or a landlord's own account). Postgres row-level security lets a user see a row if they are a member of that organisation, or if they are the invited landlord the row belongs to. The policies live in [`supabase/migrations/20261128000200_security.sql`](supabase/migrations/20261128000200_security.sql) and are tested in [`supabase/tests/rls_test.sql`](supabase/tests/rls_test.sql), which checks among other things that one agency cannot read or write another agency's data and that an invite only works for the email it was sent to.

Database triggers write every insert, update and delete to `audit_log`, which clients can read but never write. Document views, data pack downloads and emails are logged too.

## Project layout

```
src/
  app/
    page.tsx                  public landing page and postcode checker
    login/, auth/             magic link and Google sign-in
    (app)/                    signed-in app: dashboard, landlords, properties, audit, settings
    (app)/actions/            server actions, one file per area
    api/                      postcode lookup, CSV export, file viewer, data pack, cron, Stripe
  lib/
    domain/                   pure business rules: dates, regions, certificates, compliance, tax, CSV
    ai/extract.ts             Claude document reading
    data.ts                   data access layer and row types
    supabase/                 server, browser and admin clients
  proxy.ts                    session refresh and sign-in redirect
supabase/
  migrations/                 schema, security, storage, region dates
  tests/                      Supabase stubs and RLS tests
tests/unit/                   Vitest tests for src/lib/domain
```

## Run it locally

You need Node 22 and a Supabase project in the London region.

1. Install dependencies.

   ```bash
   npm install
   ```

2. Apply the database migrations. With the Supabase CLI linked to your project:

   ```bash
   npx supabase link --project-ref <your-project-ref>
   npx supabase db push
   ```

3. In the Supabase dashboard, add `http://localhost:3000/auth/callback` to the redirect URLs. For Google sign-in, also enable Google under Authentication > Providers, then set `GOOGLE_AUTH_ENABLED=true` in `.env.local` and in Vercel; the button stays hidden until you do.

4. Copy the environment file and fill in your keys.

   ```bash
   cp .env.example .env.local
   ```

5. Start the app.

   ```bash
   npm run dev
   ```

Without `RESEND_API_KEY`, emails print to the server log. Without Stripe keys, the upgrade button is disabled.

## Tests

```bash
npm test                     # unit tests for the business rules
npm run typecheck
npm run lint
DATABASE_URL=postgres://postgres:postgres@localhost:5432/postgres npm run test:db
```

`test:db` creates a throwaway database, applies small stand-ins for Supabase's `auth` and `storage` schemas, runs every migration, then runs the row-level security assertions. CI runs both the app checks and the database tests on every pull request.

## Deploying

Deploy to Vercel in the London region (`vercel.json` sets `lhr1` and the daily cron). Set the same environment variables as `.env.example`, plus `CRON_SECRET`, which Vercel sends as a bearer token to the cron route. Point a Stripe webhook at `/api/stripe/webhook` for `checkout.session.completed` and `customer.subscription.deleted`.

Before taking real customers: register with the ICO and pay the data protection fee, publish a privacy notice, and sign data processing terms with Supabase, Vercel, Anthropic, Resend and Stripe.

## Known limits

The register has no public API, so the app prepares the data and the landlord submits on GOV.UK. Registration fields and regional dates follow published guidance while the regulations were in draft; they live in `src/lib/domain/registration.ts` and the regions migration so they can change in one place. Direct MTD submission to HMRC needs recognised-software approval and is not built yet; the CSV export works with existing HMRC-recognised software in the meantime.

## Licence

MIT. See [LICENSE](LICENSE).
