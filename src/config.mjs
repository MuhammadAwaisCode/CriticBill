export function config(env = process.env) {
  const origin = new URL(env.APP_ORIGIN || "http://localhost:3000");
  if (
    !["http:", "https:"].includes(origin.protocol) ||
    origin.href !== origin.origin + "/"
  )
    throw Error("APP_ORIGIN must be an exact HTTP(S) origin");
  if (
    origin.protocol === "http:" &&
    !["localhost", "127.0.0.1"].includes(origin.hostname)
  )
    throw Error("HTTPS required outside localhost");
  const port = Number(env.PORT || 3000);
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    throw Error("Invalid PORT");
  const project = (env.SUPABASE_URL || "").replace(/\/$/, "");
  if (project && !/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(project))
    throw Error("Use the HTTPS Supabase project URL");
  const dbReady = Boolean(
    project &&
    env.SUPABASE_PUBLISHABLE_KEY &&
    env.SUPABASE_SECRET_KEY &&
    /^[0-9a-f]{64}$/i.test(env.RATE_LIMIT_SECRET || ""),
  );
  if (origin.protocol === "https:" && !dbReady)
    throw Error(
      "Configure database credentials and RATE_LIMIT_SECRET before public startup",
    );
  return {
    analyticsSecret: env.GA4_API_SECRET,
    segment: env.RESEND_SEGMENT_ID,
    origin: origin.origin,
    secure: origin.protocol === "https:",
    host: env.HOST || "127.0.0.1",
    port,
    project,
    publicKey: env.SUPABASE_PUBLISHABLE_KEY,
    secretKey: env.SUPABASE_SECRET_KEY,
    rateSecret: env.RATE_LIMIT_SECRET,
    dbReady,
    trustProxy: env.TRUST_PROXY === "1",
    smtp: {
      host: env.SMTP_HOST,
      port: Number(env.SMTP_PORT || 465),
      secure: env.SMTP_SECURE === "true",
      user: env.SMTP_USER,
      password: env.SMTP_APP_PASSWORD,
      from: env.SMTP_FROM,
    },
    resendKey: env.RESEND_API_KEY,
    from: env.RESEND_FROM,
    to: env.ADMIN_NOTIFICATION_EMAIL,
  };
}
