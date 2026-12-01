# TrialGuard

**Never get surprise-charged again.**

TrialGuard is a single-purpose "free-trial assassin". Add a free trial in under 20 seconds, get reminded before the
charge lands, and cancel with one tap. It is *not* a subscription manager, a budgeting app or a bank aggregator.

![TrialGuard dashboard](docs/screenshot-dashboard.png)

---

## What ships in this repo

| Area | What it does |
| --- | --- |
| **Auth** | Email magic-link sign-in, no passwords. Optional Google adapter behind `ENABLE_GOOGLE_SIGNIN`. |
| **Dashboard** | Active trials sorted by urgency, big countdown, amount, currency, status, empty state. |
| **Manual add** | Service, end date/time, amount, currency, cancellation URL, phone, notes + quick presets (Netflix, Spotify, Adobe, Amazon Prime). |
| **Email forwarding** | Per-user address `u_<token>@inbox.trialguard.app`, signed webhook, rules-based parser with a confidence score, `needs_review` queue, paste fallback. |
| **Reminders** | T-3 days, T-1 day, T-2 hours, T-0 and a post-charge "Did I get charged?" check, dispatched by a backend cron job. |
| **One-tap cancel** | Opens the service's cancellation page, shows the copyable phone number + steps, "Mark as cancelled" stops every reminder. |
| **Free vs premium** | Free: 3 active trials, manual add, ads. Premium ($2.99/mo, $19.99/yr): unlimited, email forwarding, custom reminders, calendar export, ad-free. |
| **Ads** | Dashboard banner for free accounts only, test IDs in development, placeholder production IDs in `apps/web/src/config/ads.ts`. |
| **Settings** | Profile, notification permission, forwarding address with copy button, premium status, restore purchases, privacy, terms, delete account, CSV export. |
| **Seed data** | 25 services with cancellation URL, phone number and short steps. |

Everything runs with **zero credentials**: inbound email, push, mail and in-app purchases all have mock adapters.

---

## Quick start

```bash
# 1. install (npm workspaces, no pnpm required)
npm install

# 2. configure
cp .env.example .env                 # API + database
cp apps/web/.env.example apps/web/.env.local   # web app (see .env.example for the keys)

# 3. database (optional — the API migrates and seeds on boot too)
npm run migrate
npm run seed

# 4. run both apps
npm run dev                          # API on :4000, web on :3000
```

Then open <http://localhost:3000>.

> **Local mail is mocked.** The sign-in link is printed by the API *and* shown on the screen, so you can complete the
> flow without any inbox.

### Other commands

| Command | What it does |
| --- | --- |
| `npm run dev` | API + web app together |
| `npm run dev:api` / `npm run dev:web` | One at a time |
| `npm run build` | Builds `shared` → `db` → `api` → `web` |
| `npm run typecheck` | Type-checks every workspace |
| `npm test` | Runs the API suite and the shared-package suite |
| `npm run cron` | Runs one reminder dispatch cycle from the CLI |
| `npm run seed` | Seeds the 25 services + a demo account (`demo@trialguard.app`) |

---

## Repository layout

```
trialguard/
├── apps/
│   ├── api/                 Fastify + TypeScript API (Node 20+)
│   │   ├── src/adapters/    inbound email, push, mail, IAP — each with a mock mode
│   │   ├── src/routes/      auth, trials, reminders, webhook, cron, account, IAP, push, ads
│   │   ├── src/services/    domain logic (trials, reminders, parsing, subscriptions, account)
│   │   └── test/            34 API tests
│   └── web/                 Next.js 15 PWA (App Router, mobile-first)
│       ├── src/app/         landing, onboarding, auth, dashboard, add, trial detail,
│       │                    paywall, settings (+ forwarding, privacy, terms, subscription)
│       ├── src/components/  bottom nav, trial card, countdown, ad banner, paywall panel…
│       ├── public/          manifest, service worker, icon
│       └── test/            web unit tests
├── packages/
│   ├── shared/              domain types, reminder schedule, parser rules, 25-service seed
│   └── db/                  schema/migrations, Postgres driver (PGlite + node-postgres), seeder
├── scripts/                 dev runner, browser smoke test
├── .env.example             every key, documented
├── DECISIONS.md             stack choice, deviations, simplifications
└── LAUNCH_CHECKLIST.md      what to configure before shipping
```

---

## Database

`packages/db/migrations/001_init.sql` is plain Postgres and applies unchanged to Supabase. It creates the canonical
tables (`users`, `trials`, `reminders`, `cancellation_instructions`, `email_ingests`, `subscriptions`, `ad_events`) plus
four small supporting tables (`auth_tokens`, `sessions`, `push_subscriptions`, `mock_outbox`).

**Row-level access is enforced by Postgres, not by the application.** Every user-scoped table has an RLS policy that
resolves the caller from `request.jwt.claims`; the API downgrades to the unprivileged role (`app_user` locally,
`authenticated` on Supabase) for every user-scoped statement, so the same policies apply in dev and in production.
Admin work (cron dispatch, account deletion, seeding) runs with elevated privileges and only touches the rows it owns.

Two drivers, one SQL file:

| `DATABASE_DRIVER` | Use case |
| --- | --- |
| `pglite` | Local development and tests — Postgres compiled to WASM, data in `.pglite/`. |
| `postgres` | Production — `node-postgres` against Supabase (direct or pooler URL). |

---

## Try the inbound email webhook

With `INBOUND_EMAIL_PROVIDER=mock`, the webhook expects an HMAC-SHA256 (hex) of the raw body in the
`x-trialguard-signature` header:

```bash
BODY='{"to":"u_<your-token>@inbox.trialguard.app","from":"no-reply@netflix.com","subject":"Your Netflix free trial ends soon","text":"Your Netflix trial ends on December 24, 2027 at 11:59 PM. You will be charged $15.49 unless you cancel. Cancel here: https://www.netflix.com/cancelplan"}'
SIG=$(printf '%s' "$BODY" | openssl dgst -sha256 -hmac "$INBOUND_EMAIL_SECRET" -hex | awk '{print $2}')

curl -sS -X POST http://localhost:4000/webhooks/inbound-email \
  -H 'content-type: application/json' \
  -H "x-trialguard-signature: $SIG" \
  -d "$BODY"
```

The response tells you what happened (`created`, `needs_review` or `ignored`) and the trial appears on the dashboard
within seconds. With Postmark/Mailgun/SendGrid configured, the same endpoint verifies the provider's own signature
instead.

---

## Scheduled reminders

`POST /internal/cron/dispatch-reminders` (header `x-cron-secret`) sends every reminder that is due. Run it every five
minutes — the cron setup for the common providers is in `LAUNCH_CHECKLIST.md`. `npm run cron` runs a single cycle
locally.

---

## Tests

```bash
npm test                    # 34 API tests + 16 shared-package tests
npm run test:api
npm run test:shared
```

| Suite | Covers |
| --- | --- |
| `apps/api/test/trials.test.ts` | trial creation, validation, urgency sorting, cross-user isolation |
| `apps/api/test/reminders.test.ts` | default offsets, past reminders skipped, dispatch + deep link, custom schedule (premium only) |
| `apps/api/test/limits.test.ts` | free limit of 3, paywall on the 4th trial, premium unlimited, purchase + restore |
| `apps/api/test/cancellation.test.ts` | "Mark as cancelled" cancels reminders, instructions returned, charge report |
| `apps/api/test/webhook.test.ts` | forwarded email → trial, snippet only (no body), low confidence → review, bad signature → 401, paste fallback |
| `apps/api/test/account.test.ts` | CSV export, hard delete of user + trials + reminders + ingests, settings |
| `packages/shared/test/` | parser rules, confidence scoring, reminder schedule, countdown, money, CSV |

There is also a browser smoke test that drives the real app end to end (sign-up → add trial → countdown → cancel →
paywall → ad → CSV export):

```bash
node scripts/e2e-smoke.mjs      # needs the API on :4000 and the web app on :3000
```

---

## Acceptance criteria

| # | Criterion | Where it is verified |
| --- | --- | --- |
| 1 | Sign up, add a trial, see a countdown in under 60 seconds | `scripts/e2e-smoke.mjs` (browser) + `trials.test.ts` |
| 2 | Forwarded email creates a trial or a `needs_review` item | `webhook.test.ts` (mock provider) |
| 3 | Reminders scheduled at the configured times, deep-linking to the trial | `reminders.test.ts` |
| 4 | "Mark as cancelled" cancels all future reminders | `cancellation.test.ts` |
| 5 | The 4th active trial on free triggers the paywall | `limits.test.ts` + browser smoke test |
| 6 | Premium purchase and restore work in sandbox/mock mode | `limits.test.ts` |
| 7 | Banner ad for free accounts, absent for premium | browser smoke test + `apps/web/test/app.test.ts` |
| 8 | Account deletion removes user, trials, reminders and ingests | `account.test.ts` |
| 9 | CSV export downloads | `account.test.ts` + browser smoke test |
| 10 | Every screen handles empty, loading, error and offline states | `apps/web/src/components/States.tsx`, `OfflineBanner.tsx` |

---

## What is mocked and what must be configured before launch

| Integration | Local behaviour | Production |
| --- | --- | --- |
| Inbound email | `mock` provider with HMAC signature | Set `INBOUND_EMAIL_PROVIDER` + secret, point the provider at `POST /webhooks/inbound-email` |
| Magic-link mail | Printed to the console and written to `mock_outbox` | Set `MAIL_PROVIDER=resend` + `RESEND_API_KEY` |
| Push | Written to `mock_outbox` | Set `PUSH_PROVIDER=webpush` + VAPID keys (or `expo`) |
| In-app purchase | Always succeeds (sandbox) | Set `IAP_PROVIDER=revenuecat` + API key, or wire the store SDKs |
| Database | PGlite in `.pglite/` | Set `DATABASE_URL` (Supabase) |
| Ads | Public test unit, placeholder banner | Replace the AdMob app id + production unit |

See `LAUNCH_CHECKLIST.md` for the full list.

---

## Deploying

The API is a plain Node server (`npm run build && node apps/api/dist/index.js`) and the web app is a static Next.js
export/server. Both need the same environment variables; the web app additionally needs the `NEXT_PUBLIC_*` ones at
**build** time.

On Supabase: apply `packages/db/migrations/001_init.sql` to the project database, set `DATABASE_URL` to the pooler URL
and `DB_APP_ROLE=authenticated`, then seed the 25 services with `npm run seed`.
