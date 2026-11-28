import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ActionForm } from "@/components/action-form";
import { Button, Card, Field, Input } from "@/components/ui";
import { APP_NAME } from "@/lib/brand";
import { env } from "@/lib/env";
import { sendMagicLink, signInWithGoogle } from "./actions";

export const metadata: Metadata = { title: "Sign in" };

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center px-6 py-12">
      <Link href="/" className="mb-8 text-lg font-semibold">
        {APP_NAME}
      </Link>
      <Card>
        <h1 className="text-xl font-semibold">Sign in</h1>
        <p className="mb-5 mt-1 text-sm text-zinc-600">No password needed. We email you a link.</p>
        <Suspense>
          <LoginForms searchParams={searchParams} />
        </Suspense>
      </Card>
      <p className="mt-4 text-center text-xs text-zinc-500">
        See how we use your data in our{" "}
        <Link href="/privacy" className="underline hover:text-zinc-900">
          privacy notice
        </Link>
        .
      </p>
    </main>
  );
}

async function LoginForms({ searchParams }: { searchParams: PageProps<"/login">["searchParams"] }) {
  const params = await searchParams;
  const next = typeof params.next === "string" ? params.next : "/dashboard";
  return (
    <div className="space-y-5">
      {params.error ? (
        <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-800">
          Sign-in did not complete. Please try again.
        </p>
      ) : null}
      <ActionForm action={sendMagicLink} submitLabel="Email me a link" pendingLabel="Sending…">
        <input type="hidden" name="next" value={next} />
        <Field label="Email" name="email">
          <Input name="email" type="email" autoComplete="email" required />
        </Field>
      </ActionForm>
      {env.googleAuthEnabled() ? (
        <>
          <div className="flex items-center gap-3 text-xs text-zinc-500">
            <span className="h-px flex-1 bg-zinc-200" />
            or
            <span className="h-px flex-1 bg-zinc-200" />
          </div>
          <form action={signInWithGoogle}>
            <input type="hidden" name="next" value={next} />
            <Button type="submit" variant="secondary" className="w-full">
              Continue with Google
            </Button>
          </form>
        </>
      ) : null}
    </div>
  );
}
