import Link from "next/link";
import { APP_NAME } from "@/lib/brand";

export function SiteFooter() {
  return (
    <footer className="no-print mt-auto border-t border-zinc-200">
      <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-2 px-6 py-6 text-sm text-zinc-500">
        <span>{APP_NAME}</span>
        <nav aria-label="Legal">
          <Link href="/privacy" className="hover:text-zinc-900 hover:underline">
            Privacy notice
          </Link>
        </nav>
      </div>
    </footer>
  );
}
