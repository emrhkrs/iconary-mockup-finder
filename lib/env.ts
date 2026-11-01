/** Centralized, validated environment access. Server-only values must never be imported by client code. */

function required(name: string, value: string | undefined) {
  if (!value) throw new Error(`Missing required environment variable ${name}`);
  return value;
}

export const publicEnv = {
  supabaseUrl: () => required("NEXT_PUBLIC_SUPABASE_URL", process.env.NEXT_PUBLIC_SUPABASE_URL),
  supabaseAnonKey: () => required("NEXT_PUBLIC_SUPABASE_ANON_KEY", process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY),
  siteUrl: () => (process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000").replace(/\/$/, ""),
};

export const serverEnv = {
  serviceRoleKey: () => required("SUPABASE_SERVICE_ROLE_KEY", process.env.SUPABASE_SERVICE_ROLE_KEY),
  /** Secret used to hash IPs and sign guest cookies. */
  appSecret: () => required("APP_SECRET", process.env.APP_SECRET),
  legacyAdminPassword: () =>
    process.env.LEGACY_ADMIN_PASSWORD_ENABLED === "false" ? undefined : process.env.ADMIN_PASSWORD,
  cronSecret: () => process.env.CRON_SECRET,
  resendApiKey: () => process.env.RESEND_API_KEY,
  emailFrom: () => process.env.EMAIL_FROM || "ICONARY <hello@iconarymockup.com>",
  etsy: () => ({
    keystring: process.env.ETSY_API_KEYSTRING,
    sharedSecret: process.env.ETSY_SHARED_SECRET,
    shopId: process.env.ETSY_SHOP_ID,
  }),
  isProduction: () => process.env.NODE_ENV === "production",
};
