import type { Metadata } from "next";
import { Card, EmptyState, PageHeader } from "@/components/ui";
import { requireWorkspace } from "@/lib/data";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Audit log" };

const LABELS: Record<string, string> = {
  "insert:properties": "Added a property",
  "update:properties": "Updated a property",
  "delete:properties": "Deleted a property",
  "insert:landlords": "Added a landlord",
  "update:landlords": "Updated a landlord",
  "insert:certificates": "Uploaded a certificate",
  "update:certificates": "Changed a certificate",
  "delete:certificates": "Deleted a certificate",
  "insert:transactions": "Recorded income or an expense",
  "delete:transactions": "Removed income or an expense",
  "document.viewed": "Opened a document",
  "datapack.viewed": "Viewed a data pack",
  "datapack.downloaded": "Downloaded a data pack",
  "email.chase": "Sent a chase email",
  "email.invite": "Sent a landlord invite",
  "email.reminder": "Sent an automatic reminder",
};

export default async function AuditPage() {
  const session = await requireWorkspace();
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase
    .from("audit_log")
    .select("id, actor_email, action, record_table, record_id, detail, created_at")
    .order("created_at", { ascending: false })
    .limit(200);
  const rows = data ?? [];

  return (
    <>
      <PageHeader title="Audit log" description="Every change and document view in your organisation, newest first. Kept for data protection and dispute evidence." />
      {!session.organisation ? (
        <EmptyState title="Audit log is for agent and landlord accounts" />
      ) : rows.length === 0 ? (
        <EmptyState title="Nothing logged yet" />
      ) : (
        <Card className="overflow-x-auto p-0">
          <table className="w-full text-left text-sm">
            <thead className="text-zinc-600">
              <tr>
                <th className="px-5 py-3 font-medium">When</th>
                <th className="px-5 py-3 font-medium">Who</th>
                <th className="px-5 py-3 font-medium">What</th>
                <th className="px-5 py-3 font-medium">Detail</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-t border-zinc-100 align-top">
                  <td className="whitespace-nowrap px-5 py-2 text-zinc-600">
                    {new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/London" }).format(new Date(r.created_at))}
                  </td>
                  <td className="px-5 py-2">{r.actor_email ?? "System"}</td>
                  <td className="px-5 py-2">{LABELS[r.action] ?? r.action}</td>
                  <td className="max-w-md truncate px-5 py-2 font-mono text-xs text-zinc-500">
                    {r.detail ? Object.keys(r.detail as object).join(", ") : ""}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </>
  );
}
