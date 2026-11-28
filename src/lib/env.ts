import "server-only";

/**
 * Server-side configuration. Values are read lazily so `next build` works
 * without secrets, and a missing key fails loudly at the point it is used.
 */
function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing environment variable ${name}. See .env.example.`);
  return value;
}

export const env = {
  supabaseUrl: () => required("NEXT_PUBLIC_SUPABASE_URL"),
  supabaseKey: () => process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? required("NEXT_PUBLIC_SUPABASE_ANON_KEY"),
  supabaseSecretKey: () => process.env.SUPABASE_SECRET_KEY ?? required("SUPABASE_SERVICE_ROLE_KEY"),
  siteUrl: () => process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000",
  /** On only once the Google provider is set up in Supabase Auth. */
  googleAuthEnabled: () => ["true", "1", "yes"].includes(process.env.GOOGLE_AUTH_ENABLED?.trim().toLowerCase() ?? ""),
  anthropicModel: () => process.env.ANTHROPIC_MODEL || "claude-sonnet-5-5",
  /** Optional: when unset, AI reading goes through Vercel AI Gateway instead. */
  anthropicKeyIfSet: () => process.env.ANTHROPIC_API_KEY || null,
  /**
   * AI Gateway model ID; must exist in https://ai-gateway.vercel.sh/v1/models.
   * Separate from ANTHROPIC_MODEL because the ID formats differ.
   */
  aiGatewayModel: () => process.env.AI_GATEWAY_MODEL || "anthropic/claude-sonnet-5.5",
  /** Optional AI Gateway key for running outside Vercel; on Vercel, OIDC is used. */
  aiGatewayKey: () => process.env.AI_GATEWAY_API_KEY || null,
  resendKey: () => process.env.RESEND_API_KEY ?? null,
  emailFrom: () => process.env.EMAIL_FROM ?? "LetReady <reminders@example.com>",
  cronSecret: () => required("CRON_SECRET"),
  stripeKey: () => required("STRIPE_SECRET_KEY"),
  stripeWebhookSecret: () => required("STRIPE_WEBHOOK_SECRET"),
  stripePrice: (plan: "agent" | "landlord") =>
    required(plan === "agent" ? "STRIPE_PRICE_AGENT_PER_LANDLORD" : "STRIPE_PRICE_LANDLORD_MONTHLY"),
};
