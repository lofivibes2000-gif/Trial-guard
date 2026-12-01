# Decisions

Every deviation from the brief, and the reasoning behind it.

---

## 1. Stack: Next.js PWA instead of React Native / Expo

**Decision:** `apps/web` is a **Next.js 15 (App Router) installable PWA** with a mobile-first UI, not an Expo app.

**Why:** the brief allows this explicitly ("If Expo adds too much surface area for a single pass, use a responsive
Next.js PWA that behaves like an app; state this choice in the README"). Expo would have added a native toolchain
(build profiles, simulators, EAS config) without changing a single product behaviour, and it cannot be verified in a
CI sandbox the way the PWA can (real browser, real Web Push, installable manifest, service worker).

**What we kept from the brief:** the mobile-first layout, the bottom tabs (Dashboard / Add / Settings), the onboarding
slides, the trial detail + cancel flow, the paywall, the settings screen — all exactly as specified, plus a web
manifest and service worker so it installs on a phone home screen and receives Web Push.

**What is genuinely different:** no app-store build; push uses **Web Push (VAPID)** as the primary channel instead of
Expo Notifications. The API keeps an **Expo push adapter** so a future native app can reuse the same endpoint — an
Expo device token is recognised by the `ExponentPushToken[...]` prefix on the stored endpoint.

---

## 2. Backend: Fastify + Postgres, Supabase-compatible

**Decision:** `apps/api` is a **Fastify 5** service that talks to **Postgres** through one SQL file, with two drivers:

* **PGlite** (Postgres compiled to WASM) for local development and tests — real Postgres semantics, no credentials, no
  native build;
* **node-postgres** for production (Supabase direct or pooler connection).

**Why not Supabase Edge Functions?** The brief allows "Node/Fastify or Supabase Edge Functions" for the API, but the
scheduled job, the signature-verified inbound webhook, the CSV export and the account deletion all want a single
long-running process with a connection pool and the full Postgres feature set. The same SQL runs on Supabase
unchanged, so nothing is lost.

**Supabase is still first-class:** the migration creates the `app_user` role locally and grants to `authenticated` when
it exists, so the identical schema and RLS policies apply on Supabase. Set `DATABASE_URL` and `DB_APP_ROLE=authenticated`
and nothing else changes.

**Row-level security is real, not application-level filtering.** The API runs every user-scoped statement inside a
transaction that does `set local role <unprivileged role>` and `set_config('request.jwt.claims', …)`, so the Postgres
RLS policies are the ones enforcing access — in development and in production. The tests assert cross-user isolation.

---

## 3. Auth: our own magic-link tokens, Supabase only for Google

**Decision:** the magic-link flow is implemented in the API (single-use token in `auth_tokens`, session token in
`sessions`, cookie `tg_session`). Supabase is used only for the optional **Google** sign-in adapter
(`ENABLE_GOOGLE_SIGNIN=true`).

**Why:** keeping two identity stores (Supabase `auth.users` **and** our `users` table) in sync is a permanent source of
bugs, and the brief's own data model has no place for a second user table. One identity store in Postgres keeps the
model exactly as specified; the Google adapter is a thin seam over Supabase OAuth.

**Supabase Auth** could be enabled instead, but then `users` would have to be linked to `auth.users` on every sign-in.
That is a deliberate trade, recorded here rather than hidden.

---

## 4. Additive schema changes

The brief lists the columns of each table. These were added because the features cannot work without them, and they
are all optional:

| Table | Added | Why |
| --- | --- | --- |
| `users` | `email_reminders_enabled boolean` | "optional email reminders" needs a preference |
| `users` | `reminder_schedule jsonb` | "user can edit times" needs somewhere to store the custom schedule |
| `reminders` | `kind text` (`standard` / `post_charge`) | to recognise the "Did I get charged?" check without guessing from the offset |
| *(new table)* | `auth_tokens` | magic-link tokens |
| *(new table)* | `sessions` | sessions behind the cookie |
| *(new table)* | `push_subscriptions` | Web Push / Expo endpoints |
| *(new table)* | `mock_outbox` | mock mail + push + IAP log, so local runs are inspectable |

No column of the specified model was removed or renamed.

---

## 5. Forwarding addresses: `u_<token>`, not `u_<uuid>`

The brief says each user gets `u_<id>@inbox.trialguard.app`. The shape is kept exactly, but the token is a **random
16-hex-character public identifier**, not the internal user UUID — leaking the row id of a user through an email address
is not worth the symmetry. The webhook resolves the address with a unique index on `users.forwarding_address`.

---

## 6. Free tier rules

* The limit is on **active** trials only (`status = 'active'`). Cancelling a trial frees a slot immediately.
* The limit is checked when a trial is created **and** when a `needs_review` trial is confirmed (it becomes active
  then).
* `POST /api/trials` with `source = 'email'` on a free account is rejected with `402 PREMIUM_REQUIRED` — email
  forwarding is a paid feature.
* **Pasting** an email is treated as manual adding (it is a deliberate, manual action) and therefore counts against
  the free limit instead of being blocked. This keeps the paste fallback usable for free accounts while the automated
  path stays premium.
* A forwarded email for a free account is **never dropped**: it is stored as `needs_review` so the user can confirm it
  manually. Data is not lost behind a paywall.

---

## 7. Reminder channels

Default schedule: **push** for T-3 days, T-1 day, T-2 hours and T-0; **email** for the post-charge "Did I get charged?"
check (it is a question, not an alert). If the user switches email reminders off, the email-channel reminder is created
as a push instead.

A reminder whose moment has already passed is never scheduled — a trial added 2 hours before it ends gets T-2h/T-0/post-charge
only.

---

## 8. Trial status semantics

| Status | Meaning |
| --- | --- |
| `active` | the trial is running (or has ended and the charge check is still open) |
| `needs_review` | parsed from an email with low confidence, or created by the free-tier email path — no reminders until confirmed |
| `cancelled` | the user cancelled (or answered "no charge" to the post-charge check) — reminders stopped, archived |
| `charged` | the user confirmed a charge went through — terminal |

The cron job never changes a status on its own. It only asks.

---

## 9. The 25 services: phone numbers are best-effort

`packages/shared/src/services.ts` ships the 25 services with a cancellation URL, steps and a phone number **where one
could be verified** (Netflix, Spotify, Adobe, Grammarly, Microsoft 365, Apple/Apple Music, iCloud+). Where no public
support number is published, the phone is `null` and the help-centre route is listed in the steps instead of inventing
a number. Every row carries a `last_verified_at` stamp, and `LAUNCH_CHECKLIST.md` requires re-verifying all 25 against
the providers' own pages before launch.

---

## 10. Parsing

The parser is **rules-based**, not an LLM: service aliases (25 services × several aliases each), date patterns
(ISO, `March 14, 2026`, `14 March 2026`, `03/14/2027`), times, money (`$`, `€`, `£`, `USD 9.99`), and cancellation
links. The confidence score is the sum of the signals that matched (service 0.35/0.30, date 0.30, amount 0.15,
currency 0.05, cancellation link 0.15, trial keyword 0.05), capped at 1.0.

Below **0.65**, or with no date at all, the trial is created as `needs_review` and the user is asked to confirm it.
The full email body is never stored — only the extracted fields, a ≤160-character snippet with e-mail addresses and card
numbers redacted, and the confidence score.

---

## 11. Ads

The banner is rendered **only on the dashboard**, **only for free accounts** — never on the add-trial form and never on
the cancellation screen. `apps/web/src/config/ads.ts` holds the public test unit for development and a
`REPLACE_WITH_PROD_BANNER_UNIT` placeholder for production; the AdMob script is only injected when a real app id is
configured. Impressions are recorded in `ad_events`.

---

## 12. Non-goals honoured

No bank connections. No inbox scraping. No passwords or card credentials. No virtual cards (a "Coming soon" note sits in
the premium subscription screen). No browser extension. Nothing outside the brief's feature list was added.
