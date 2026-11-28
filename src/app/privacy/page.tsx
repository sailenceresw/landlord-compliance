import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { APP_NAME, DATA_CONTROLLER } from "@/lib/brand";
import { env } from "@/lib/env";

export const metadata: Metadata = {
  title: "Privacy notice",
  description: `How ${APP_NAME} collects, uses and protects personal data.`,
};

const LAST_UPDATED = "28 November 2026";
const TO_BE_ADDED = "to be added before launch";

/**
 * Every service that receives personal data, and exactly what it receives.
 * Keep this in step with the code: src/lib/ai, src/lib/email, src/lib/stripe,
 * src/lib/domain/regions (postcodes.io) and the Supabase and Vercel setup.
 */
const PROCESSORS: { name: string; purpose: string; data: string; location: string }[] = [
  {
    name: "Supabase",
    purpose: "Database, file storage and sign-in",
    data: "Everything stored in your account, including uploaded certificates and receipts",
    location: "London, United Kingdom",
  },
  {
    name: "Vercel",
    purpose: "Hosting the website and the daily reminder job, and passing uploaded documents to Anthropic for reading",
    data: "Requests to the site, including IP address, in short-lived server logs. Uploaded documents pass through Vercel's AI Gateway on their way to Anthropic, which is the only service allowed to read them.",
    location: "Website: London, United Kingdom. AI Gateway: global, including outside the UK",
  },
  {
    name: "Anthropic",
    purpose: "Reading the dates, type and amounts on a certificate or receipt you upload",
    data: "The whole uploaded file, including anything printed on it, only when you upload it, sent directly or through Vercel's AI Gateway. The result is shown to you to confirm before anything is saved.",
    location: "United States",
  },
  {
    name: "Resend",
    purpose: "Sending reminder, invite and chaser emails",
    data: "The recipient's email address and the email's content",
    location: "United States",
  },
  {
    name: "Stripe",
    purpose: "Taking subscription payments",
    data: "Your account email and an internal account ID. Card details go straight to Stripe and never reach us.",
    location: "United States and Ireland",
  },
  {
    name: "Google",
    purpose: "Signing in, only if you choose “Continue with Google”",
    data: "Google confirms your name and email address to us",
    location: "United States",
  },
  {
    name: "Sentry",
    purpose: "Telling us when something breaks, so we can fix it",
    data: "Error reports: what went wrong and the page address with ids and query strings removed. No names, emails, form contents or cookies.",
    location: "European Union",
  },
  {
    name: "PostHog",
    purpose: "Counting which pages are used, to improve sign-up",
    data: "Pages visited (ids and query strings removed), browser type, and a sign-up event. No cookies, no names or emails, no recordings.",
    location: "European Union",
  },
  {
    name: "postcodes.io",
    purpose: "Finding which region a property is in",
    data: "The postcode you enter, and nothing else",
    location: "United Kingdom",
  },
];

export default function PrivacyPage() {
  const controller = DATA_CONTROLLER.name ?? `The operator of ${APP_NAME} (name ${TO_BE_ADDED})`;
  const contact = DATA_CONTROLLER.email;
  // Describe Google only while Google sign-in is actually offered.
  const google = env.googleAuthEnabled();
  // List a service only while it is actually switched on.
  const enabled: Record<string, boolean> = {
    Google: google,
    Sentry: Boolean(process.env.NEXT_PUBLIC_SENTRY_DSN),
    PostHog: Boolean(process.env.NEXT_PUBLIC_POSTHOG_KEY),
  };
  const processors = PROCESSORS.filter((p) => enabled[p.name] ?? true);

  return (
    <main className="mx-auto w-full max-w-3xl px-6 py-12">
      <Link href="/" className="text-lg font-semibold">
        {APP_NAME}
      </Link>

      <h1 className="mt-10 text-3xl font-semibold tracking-tight">Privacy notice</h1>
      <p className="mt-2 text-sm text-zinc-600">Last updated {LAST_UPDATED}</p>

      {DATA_CONTROLLER.name && DATA_CONTROLLER.email ? null : (
        <p role="note" className="mt-6 rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          This is a draft for review before public launch. The operator&apos;s legal name and contact details are
          still to be added.
        </p>
      )}

      <Section title="Who we are">
        <p>
          {controller} is responsible for personal data processed by {APP_NAME}.
          {DATA_CONTROLLER.icoNumber
            ? ` We are registered with the Information Commissioner's Office, registration number ${DATA_CONTROLLER.icoNumber}.`
            : null}
        </p>
        <p>
          Contact for privacy questions: {contact ? <a href={`mailto:${contact}`}>{contact}</a> : TO_BE_ADDED}.
        </p>
        <p>
          When a letting agent or accountant uses {APP_NAME} to manage their landlords, the agent decides why and how
          that landlord data is used and is responsible for it. We process it on the agent&apos;s instructions.
        </p>
      </Section>

      <Section title="What we collect">
        <ul>
          <li>
            <strong>Account details:</strong> your email address, and the name and type of your organisation.
          </li>
          <li>
            <strong>Landlord details:</strong> name, email, phone, correspondence address and, for companies, the
            Companies House number.
          </li>
          <li>
            <strong>Property details:</strong> address, postcode, property type, bedrooms, tenancy type and start
            date, and registration status and number.
          </li>
          <li>
            <strong>Documents:</strong> gas safety certificates, electrical reports (EICR), energy performance
            certificates (EPC) and receipts you upload, plus the dates and amounts read from them.
          </li>
          <li>
            <strong>Income and expenses</strong> you record against a property.
          </li>
          <li>
            <strong>Pilot and waitlist sign-ups:</strong> name, email, whether you are an agent, accountant or
            landlord, your firm, portfolio size, whether you want a pilot, and any note you add. To stop spam we also
            keep a one-way, keyed hash of your IP address, which cannot be turned back into the address.
          </li>
          <li>
            <strong>An activity log</strong> of who added, changed or opened records and documents: their email
            address, the time, which fields changed and non-personal values such as statuses, dates and amounts.
            Names, contact details, street addresses and free-text notes are recorded only as &ldquo;changed&rdquo;,
            never copied into the log.
          </li>
        </ul>
        <p>
          We do not ask for tenants&apos; details. Uploaded certificates and receipts can still show other people&apos;s
          names or addresses, such as an occupant named on a gas safety record, so treat them as personal data.
        </p>
      </Section>

      <Section title="Why we use it, and our lawful basis">
        <ul>
          <li>
            <strong>To provide the service you signed up for</strong> (contract): your account, registration
            checklists, certificate tracking, compliance status and tax-quarter exports.
          </li>
          <li>
            <strong>To send reminders and chasers</strong> (legitimate interests): emails before a certificate expires
            or a registration deadline passes, and messages an agent sends to their landlords.
          </li>
          <li>
            <strong>To keep an audit trail and keep the service secure</strong> (legitimate interests, and legal
            obligations where a record must be kept).
          </li>
          <li>
            <strong>To take payment</strong> (contract), through Stripe.
          </li>
          <li>
            <strong>To contact you about the pilot</strong> if you joined the waitlist (legitimate interests). We do
            not add you to marketing lists.
          </li>
        </ul>
        <p>
          Reading a document with AI only produces a suggestion. A person must confirm it before it counts, and
          unconfirmed suggestions are never used for compliance status or reminders.
        </p>
      </Section>

      <Section title="Who we share it with">
        <p>
          We use these services to run {APP_NAME}, each under a contract that limits its use of the data. The table
          shows exactly what each one receives. We do not sell personal data or use it for advertising.
        </p>
        <div className="not-prose mt-4 overflow-x-auto rounded-lg border border-zinc-200 bg-white">
          <table className="w-full text-left text-sm">
            <thead className="bg-zinc-50 text-zinc-600">
              <tr>
                <th className="px-3 py-2 font-medium">Service</th>
                <th className="px-3 py-2 font-medium">Used for</th>
                <th className="px-3 py-2 font-medium">What it receives</th>
                <th className="px-3 py-2 font-medium">Where</th>
              </tr>
            </thead>
            <tbody>
              {processors.map((p) => (
                <tr key={p.name} className="border-t border-zinc-100 align-top">
                  <td className="px-3 py-2 font-medium">{p.name}</td>
                  <td className="px-3 py-2">{p.purpose}</td>
                  <td className="px-3 py-2">{p.data}</td>
                  <td className="px-3 py-2">{p.location}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p>
          Your account data is stored in London. Where a service above is outside the UK, the transfer is protected by safeguards approved under UK
          data protection law, such as the International Data Transfer Addendum.
        </p>
      </Section>

      <Section title="Cookies">
        <p>
          We use only the cookies needed to keep you signed in. They are strictly necessary, so they do not need your
          consent. We do not use advertising or tracking cookies.
        </p>
      </Section>

      <Section title="How long we keep it">
        <ul>
          <li>
            Account, landlord and property data: while the account is open, then deleted within 90 days of closure.
            Deleting a property also deletes its uploaded documents.
          </li>
          <li>
            Income, expense and receipt records: up to 6 years, because HMRC can ask landlords to show records for that
            long.
          </li>
          <li>Pilot and waitlist sign-ups: until 12 months after launch, or sooner if you ask us to remove you.</li>
          <li>
            The activity log: up to 6 years, so agents can show what was done and when. It outlives deleted records on
            purpose.
          </li>
        </ul>
      </Section>

      <Section title="How we protect it">
        <ul>
          <li>Each organisation can see only its own data. The database enforces this, not just the website.</li>
          <li>Documents are stored privately and opened only through links that expire after one minute.</li>
          <li>
            Sign-in uses one-time email links{google ? " or Google" : ""}, so there are no passwords to leak.
          </li>
        </ul>
      </Section>

      <Section title="Your rights">
        <p>
          You can ask to see, correct, delete or receive a copy of your personal data, object to or restrict how we
          use it, and withdraw consent where we rely on it. Contact us at the address above. If the data was added by
          your letting agent or accountant, you can also ask them directly.
        </p>
        <p>
          If you are unhappy with how we handle your data, you can complain to the Information Commissioner&apos;s
          Office at <a href="https://ico.org.uk/make-a-complaint/">ico.org.uk/make-a-complaint</a>.
        </p>
      </Section>

      <Section title="Changes">
        <p>We will update this notice when what we collect or who we share it with changes, and change the date above.</p>
      </Section>
    </main>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-10 space-y-3 text-zinc-700 [&_a]:underline [&_li]:ml-5 [&_li]:list-disc [&_li]:mt-1 [&_strong]:text-zinc-900">
      <h2 className="text-xl font-semibold text-zinc-900">{title}</h2>
      {children}
    </section>
  );
}
