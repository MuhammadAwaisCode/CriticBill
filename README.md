# CriticBill — Concept D, full-stack landing page (V3)

This is a locally runnable lead-capture application, not the full FBR invoicing SaaS. The approved Concept D layout has been reconstructed from the conversation requirements; the previous ZIP and exact HTML could not be recovered. The supplied logo is used. The self-service and managed-service offers are separated and marked as proposed. No external integrations are simulated as successful.

## Run on Windows (VS Code)
1. Extract this ZIP into a new folder. Do not overwrite your existing project.
2. Install Node.js 22.13+ (a supported newer Node LTS with `node:sqlite` is also suitable).
3. Open the extracted `CriticBill` folder in VS Code. Run `npm run setup` and save the generated admin password securely. It is displayed once, and `.env` is never overwritten by setup.
4. Run `npm start` or double-click `start.bat` (which performs setup if required).
5. Open http://127.0.0.1:3000 for the landing page; http://127.0.0.1:3000/admin for the admin dashboard. Username: `admin` by default. No npm install is required; there are no third-party runtime dependencies.
6. Use synthetic test details only. Submit a demo request, log in as admin, change its status, and refresh the page to check persistence.
7. Run `npm test` for isolated automated backend tests. Run `npm run backup` to make a consistent local SQLite snapshot (protect the backup as sensitive data).

## Files
- `public/index.html`: landing page, product sample, pricing, FAQ, demo form.
- `public/style.css`: fluid responsive layout and lightweight motion.
- `public/app.js`: form validation/submit, plan selection, bounded typing animation with reduced-motion support.
- `public/logo.webp`: resized original brand logo.
- `public/admin.html`, `public/admin.js`: admin login, paginated requests, status management.
- `public/privacy.html`: provisional local-use privacy notice, not a launch-ready legal policy.
- `server/index.js`: HTTP server, static allowlist, APIs, server validation, origin checks, rate limits, hashed session tokens, admin authorization.
- `server/db.js`: SQLite connection and schema initialization.
- `database/schema.sql`: demo_requests, sessions, audit_log; indexes and constraints.
- `scripts/setup.js`: generates local credentials and .env.
- `scripts/backup.js`: on-demand consistent local database backup.
- `tests/api.test.js`: eight automated backend tests.
- `.env.example`: configuration reference; `.gitignore`: excludes secrets and local DB files.
- `package.json`, `start.bat`: project commands and Windows startup.

Runtime `data/criticbill.sqlite` is created automatically. The archive contains no real credentials, customer data or runtime database.

## API
| Method | Path | Access |
|---|---|---|
| GET | /api/health | Public |
| POST | /api/demo | Public, JSON, same-origin, validation and rate limit |
| POST | /api/admin/login | Same-origin, rate-limited |
| GET | /api/admin/leads?page=1 | Authenticated admin |
| PATCH | /api/admin/leads/:id | Authenticated admin, same-origin |
| POST | /api/admin/logout | Authenticated admin, same-origin |

A normalized Pakistani mobile number suppresses repeat leads for 24 hours. This is a deliberate prototype policy, not an agreed business rule. Requests are stored before success is returned; demo request receipt is not appointment confirmation. The admin status `booked` is a manual internal status, not an external calendar event.

## Verification and remaining work
Eight backend tests passed on Node 22.16.0 (SQLite emitted an experimental-feature warning). The local backup command also ran successfully. Static Chromium rendering showed no horizontal overflow at 10 viewport widths (320, 375, 390, 414, 768, 820, 1024, 1440, 1920, 3840 CSS px). Browser navigation to localhost was blocked by the execution environment, so full live browser QA, Safari/Firefox/Edge and real-device responsiveness are not certified. Target useful content in 1–2 seconds on typical mobile connections; no real network performance benchmark has been measured. The typing effect uses native JavaScript; Framer Motion was intentionally omitted to minimize dependencies. There is no scroll-reveal animation in this version so that content stays visible without scripts.

## Production gate — do not expose this prototype publicly
- Agree on privacy notice, retention/deletion process, business contact details, offer wording, operational availability and duplicate policy.
- Migrate to a production database (Assignment 2 proposes Supabase/PostgreSQL); implement least-privilege database roles, multi-tenant RLS for invoicing data, MFA-based admin auth, session and credential rotation, encrypted storage and tested offsite automated backups.
- Deploy behind HTTPS, enforce secure cookies and trusted proxy settings, use distributed rate limiting and spam protection, logging/monitoring without sensitive data, alerts, and perform security review. Local SQLite is not encrypted by this application; rate limits are in-process and the admin account is single-user.
- Integrate real transactional notifications, appointment scheduling and CRM after acquiring credentials and verifying delivery. None are active.
- Build invoicing/tenant/operator workflow separately, including authorized FBR sandbox/production integration, verified IRNs, invoice records, payments, filing/partner workflow, and managed-service intake; do not publish compliance claims until verified. No live FBR, Safepay, WhatsApp or Zoho integration is included.
- Run accessibility, responsive, browser, load and real mobile performance tests before launch. No hosting/deployment has been performed.

Business basis: Assignment 1, pp. 2 and 15 (PKR 1,800/mo proposed self-service SaaS, zero setup, uncapped invoices and backups); Assignment 2, pp. 3 and 5–6 (separate managed services, React/Node or Laravel/Supabase proposal, tiers of 6,000/12,000/22,000 PKR and caps of 75/150/350 invoices). Current implementation uses vanilla HTML/CSS/JS, Node and SQLite for the local landing-page scope, not the full production stack.
