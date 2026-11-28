import "server-only";
import { Resend } from "resend";
import { env } from "@/lib/env";

export type Email = { to: string; subject: string; text: string };

let resend: Resend | null = null;

/**
 * Sends a plain-text email through Resend. Without RESEND_API_KEY (local
 * development, previews) the email is logged instead, so flows can be tested
 * without sending anything.
 */
export async function sendEmail(email: Email): Promise<{ ok: true; id: string | null } | { ok: false; error: string }> {
  const key = env.resendKey();
  if (!key) {
    console.info(`[email:dry-run] to=${email.to} subject=${email.subject}\n${email.text}`);
    return { ok: true, id: null };
  }
  resend ??= new Resend(key);
  const { data, error } = await resend.emails.send({
    from: env.emailFrom(),
    to: email.to,
    subject: email.subject,
    text: email.text,
  });
  if (error) return { ok: false, error: error.message };
  return { ok: true, id: data?.id ?? null };
}
