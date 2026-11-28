import type { Metadata } from "next";
import { Button, Card, PageHeader } from "@/components/ui";
import { getSession } from "@/lib/data";
import { acceptInvite } from "../../actions/landlords";

export const metadata: Metadata = { title: "Accept invite" };

export default async function InvitePage({ params, searchParams }: PageProps<"/invite/[token]">) {
  const [{ token }, query, session] = await Promise.all([params, searchParams, getSession()]);
  return (
    <div className="mx-auto max-w-md">
      <PageHeader title="Accept your invite" />
      <Card>
        <p className="text-sm text-zinc-700">
          You are signed in as <strong>{session.email}</strong>. The invite must have been sent to this address.
        </p>
        {query.error ? (
          <p role="alert" className="mt-3 rounded-md bg-red-50 px-3 py-2 text-sm text-red-800">
            {String(query.error)}
          </p>
        ) : null}
        <form action={acceptInvite} className="mt-4">
          <input type="hidden" name="token" value={token} />
          <Button type="submit">Accept and view my properties</Button>
        </form>
      </Card>
    </div>
  );
}
