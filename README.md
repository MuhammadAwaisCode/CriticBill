# CriticBill V4 | Supabase PostgreSQL and Resend

Extract into a new folder. This standalone version combines the GitHub V3 landing page and plan choices with the Supabase edition's admin dashboard and MFA. It does not transfer SQLite data, passwords or prior leads. Do not overlay an existing database. This is a demo lead application. Invoicing, filing, payments and calendar booking are outside this build.

## What happens on submit

The server validates the request and calls a PostgreSQL function through Supabase Data API. It saves the name, Pakistani mobile number, optional email, business, plan, four UTM tags and consent. A repeat phone within 15 minutes is suppressed. The stored request triggers a Resend email containing the lead details to ADMIN_NOTIFICATION_EMAIL. Secure this mailbox and limit its retention. Acceptance is not delivery. If sending fails, check the dashboard and follow up manually. No automatic retry worker runs.

Marketing is optional. An opt-in sends a separate confirmation link valid for 24 hours. A deliberate confirmation adds the address to the configured Resend segment. Previously unsubscribed contacts are left alone. PostgreSQL records historical consent. Use the current Resend suppression list for sending. A repeated demo submission does not revoke prior consent. Use Resend Broadcasts with the unsubscribe link for campaigns. Campaigns are manual. No automated drip sends or advertising spend. Open Marketing.html locally for draft copy.

## Setup (Windows / VS Code)
1. Extract ZIP. Install Node.js 22.13 or newer supported LTS. Open this folder in VS Code. No `npm install` is necessary.
2. Create a **new, dedicated CriticBill Supabase project** (do not use another project's existing database). In SQL Editor run `supabase/migrations/001_criticbill.sql` once. It creates only prefixed tables/functions, within a transaction. Do not rerun against a previously migrated project; inspect first. Run `supabase/verify.sql` and review output.
3. In Supabase Authentication settings enable email/password and TOTP MFA, disable public sign-up (this application has no self-registration), create a confirmed user with a strong unique password under Authentication > Users. Edit the email in `supabase/admin-setup.sql`, run it, and verify only the intended admin has membership. Initially enroll MFA from a trusted private local device. Do not grant administrator membership to an unverified user. If the admin loses their TOTP device, verify identity out-of-band and use the Supabase Auth admin factor removal procedure; never bypass AAL2 or RLS.
4. Copy `.env.example` to `.env.local` (`Copy-Item .env.example .env.local` in PowerShell). Fill Supabase Project URL, publishable key and server-only secret key (legacy anon/service_role JWTs also supported). Generate random rate-limit secret with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`. Keep keys out of Git, browser code and screenshots. No database password needed because Data API is used.
5. In Resend create an API key with email sending and contact/segment access and verify a sending domain; fill `RESEND_API_KEY`, `RESEND_FROM` (e.g. `CriticBill <hello@yourdomain.com>`), `ADMIN_NOTIFICATION_EMAIL`. Create a dedicated empty segment for confirmed CriticBill subscribers. Set RESEND_SEGMENT_ID to its ID. For initial Resend sandbox sender restrictions, use only the permitted recipient. Omitting Resend does not prevent a database write; notification shows failed.
6. Run `npm start` or double-click `start.bat`. Open **http://localhost:3000** (use exactly this origin or change APP_ORIGIN). Admin: **http://localhost:3000/admin**. First login: enter email/password, click Set up authenticator, manually enter the displayed time-based key in your authenticator app, and verify six-digit code. Subsequent logins require TOTP. Session cookie expires in at most 30 minutes; no refresh token is stored. Without Supabase configured the public page renders but form/API cannot report success.
7. Submit a consenting test demo request using a test phone number. Check DB row, admin list, status change, audit row, duplicate request, notification acceptance and actual email receipt. Run `npm test` for offline HTTP/mock tests. See `TEST-REPORT.md` for what was actually run by the author. Run real database/Resend checks before public launch.

## Deployment candidate and verification

Use the project root, including api/index.js and vercel.json. For a Vercel preview use project name criticbill, Other preset and no build step. Set the environment variables in the host with APP_ORIGIN equal to the exact HTTPS URL. Do not commit .env.local. Test routes and proxy handling before allowing public traffic. Confirm that signup and admin cookies work on the same origin. Keep the preview private during testing.

Run npm test for HTTP tests with mocked Supabase and Resend. Optional isolated PostgreSQL test with simulated Supabase roles and auth functions:

```sh
npm install --no-save --package-lock=false @electric-sql/pglite@0.6.3
node tests/postgres.check.mjs
```

## API routes
| Method | Route | Access |
|---|---|---|
| POST | `/api/confirm` | Signed opt-in link, 24 hours |
| POST | `/api/demo` | Public, JSON with consent, validated, origin check, database & process limits |
| POST | `/api/admin/login` | Email/password, allowlist |
| GET | `/api/admin/session` | Allowlisted Auth session |
| POST | `/api/admin/mfa/enroll` | Allowlisted session, no existing verified factor |
| POST | `/api/admin/mfa/verify` | TOTP challenge and verification |
| GET | `/api/admin/requests?page=0&status=new` | AAL2 + allowlist, 25/page |
| PATCH | `/api/admin/requests` | AAL2 + allowlist, status only |
| POST | `/api/admin/logout` | Same-origin, clears cookie |

## Launch checklist (not performed here)
- Verify real Supabase schema, access grants, anon and non-admin denials, AAL1 denial, MFA enrollment and login, duplicate concurrency and audit with your project. Verify Resend delivery; the app only records API acceptance. Add monitored notification retry/outbox if needed. Confirm privacy controller, contact and data retention policy; implement deletion/retention process and backup/restore checks. Do not collect sensitive tax data on this page.
- Use HTTPS and set `APP_ORIGIN=https://your.domain` with an exact origin. Keep the Node process behind a reverse proxy; only enable `TRUST_PROXY=1` if a trusted proxy is the only network route to the server and replaces `X-Forwarded-For` with a single verified client IP. In multi-proxy/container hosting configure accordingly. Local in-process rate limits reset on restart, supplement with edge/WAF limits; database submission caps are persistent, but distributed abuse can still exhaust global cap. Deploy with supervisor, logging and alerts, secure secret storage, and review against your threat model.
- Noindex is intentionally enabled until launch approval. Privacy page is a draft, not a final legal policy. Confirm real phone/email support and product scope before advertising. Real FBR integration, payment processing, customer tenancy and tax compliance require a separately tested product implementation and authorized credentials. No guarantee of avoiding penalties.
- Measure cold/warm loads and Core Web Vitals on deployed domain and real Pakistan mobile networks. Target usable page 1–2s, no universal guarantee. LCP <=2.5s (aspire to <=2s), INP <=200ms, CLS <=0.1 at 75th percentile. Check mobile/tablet/desktop, Safari/Firefox/Edge and reduced-motion. Avoid conversion claims without actual data.

## Official API references
- https://supabase.com/docs/guides/api
- https://supabase.com/docs/guides/database/postgres/row-level-security
- https://supabase.com/docs/guides/auth/auth-mfa/totp
- https://resend.com/docs/api-reference/emails/send-email

- https://resend.com/docs/api-reference/contacts/create-contact
- https://resend.com/docs/api-reference/contacts/add-contact-to-segment
