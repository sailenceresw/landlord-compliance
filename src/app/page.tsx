import { PostcodeChecker } from "@/components/postcode-checker";
import { ButtonLink } from "@/components/ui";
import { WaitlistForm } from "@/components/waitlist-form";
import { APP_NAME } from "@/lib/brand";
import { formatUkDate } from "@/lib/domain/dates";
import { REGIONS } from "@/lib/domain/regions";

export default function Home() {
  return (
    <main className="mx-auto w-full max-w-5xl px-6 py-12">
      <header className="flex items-center justify-between">
        <span className="text-lg font-semibold">{APP_NAME}</span>
        <ButtonLink href="/login" variant="secondary">
          Sign in
        </ButtonLink>
      </header>

      <section className="mt-16 grid gap-10 md:grid-cols-2">
        <div>
          <h1 className="text-4xl font-semibold tracking-tight">Get every rental property registered before the deadline.</h1>
          <p className="mt-4 text-lg text-zinc-700">
            Every private landlord in England must register each let property on the government&apos;s new
            register. {APP_NAME} collects the details, tracks gas, electrical and EPC certificates, and keeps your
            quarterly figures ready for Making Tax Digital.
          </p>
          <div className="mt-6 flex gap-3">
            <ButtonLink href="#pilot">Join the pilot</ButtonLink>
            <ButtonLink href="/login" variant="secondary">
              Sign in
            </ButtonLink>
          </div>
        </div>
        <div className="rounded-lg border border-zinc-200 bg-zinc-100 p-6">
          <h2 className="font-medium">When is your deadline?</h2>
          <p className="mb-4 mt-1 text-sm text-zinc-600">Enter the postcode of a property you let.</p>
          <PostcodeChecker />
        </div>
      </section>

      <section className="mt-16">
        <h2 className="text-xl font-semibold">Regional deadlines</h2>
        <p className="mt-1 text-sm text-zinc-600">
          From the GOV.UK Housing Hub schedule. The regulations were in draft at the time of writing.
        </p>
        <div className="mt-4 overflow-x-auto rounded-lg border border-zinc-200 bg-white">
          <table className="w-full text-left text-sm">
            <thead className="bg-zinc-50 text-zinc-600">
              <tr>
                <th className="px-4 py-2 font-medium">Region</th>
                <th className="px-4 py-2 font-medium">Registration opens</th>
                <th className="px-4 py-2 font-medium">Deadline</th>
              </tr>
            </thead>
            <tbody>
              {REGIONS.map((r) => (
                <tr key={r.id} className="border-t border-zinc-100">
                  <td className="px-4 py-2">{r.name}</td>
                  <td className="px-4 py-2">{formatUkDate(r.opensOn)}</td>
                  <td className="px-4 py-2 font-medium">{formatUkDate(r.deadline)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="mt-16 grid gap-6 md:grid-cols-3">
        {[
          ["Registration wizard", "Postcode to deadline, then every field the register asks for, ready to copy into GOV.UK."],
          ["Certificate vault", "Upload a photo of a gas, EICR or EPC certificate. We read the dates, you confirm, we remind you."],
          ["Agent workspace", "See which landlords are ready or late by region and chase them in bulk, with an audit trail."],
        ].map(([title, body]) => (
          <div key={title}>
            <h3 className="font-medium">{title}</h3>
            <p className="mt-1 text-sm text-zinc-600">{body}</p>
          </div>
        ))}
      </section>

      <section id="pilot" className="mt-16 scroll-mt-8 rounded-lg border border-zinc-200 bg-white p-6 md:p-8">
        <h2 className="text-xl font-semibold">Join the pilot</h2>
        <p className="mb-6 mt-1 max-w-2xl text-sm text-zinc-600">
          We are working with a small group of letting agents, accountants and landlords before launch. Tell us
          about your portfolio and we will be in touch.
        </p>
        <WaitlistForm />
      </section>
    </main>
  );
}
