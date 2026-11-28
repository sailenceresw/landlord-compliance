import Link from "next/link";
import { Suspense } from "react";
import { APP_NAME } from "@/lib/brand";
import { getSession } from "@/lib/data";

const NAV = [
  { href: "/dashboard", label: "Dashboard" },
  { href: "/landlords", label: "Landlords" },
  { href: "/audit", label: "Audit log" },
  { href: "/settings", label: "Settings" },
] as const;

/**
 * App shell. The nav is static so it prerenders; only the signed-in user's
 * email reads the session, behind its own Suspense boundary.
 */
export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="flex min-h-full flex-1 flex-col">
      <header className="no-print border-b border-zinc-200 bg-white">
        <div className="mx-auto flex w-full max-w-6xl items-center gap-6 px-6 py-3">
          <Link href="/dashboard" className="font-semibold">
            {APP_NAME}
          </Link>
          <nav className="flex gap-4 text-sm text-zinc-600">
            {NAV.map((item) => (
              <Link key={item.href} href={item.href} className="hover:text-zinc-900">
                {item.label}
              </Link>
            ))}
          </nav>
          <div className="ml-auto text-sm text-zinc-600">
            <Suspense fallback={null}>
              <UserMenu />
            </Suspense>
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-8">{children}</main>
    </div>
  );
}

async function UserMenu() {
  const session = await getSession();
  return (
    <form action="/auth/signout" method="post" className="flex items-center gap-3">
      <span>{session.organisation?.name ?? session.email}</span>
      <button type="submit" className="text-zinc-500 underline-offset-2 hover:underline">
        Sign out
      </button>
    </form>
  );
}
