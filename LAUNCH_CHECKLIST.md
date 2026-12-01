# Launch checklist

Work top to bottom. The app runs today in mock mode; each item below is what turns a mock into the real thing.

## 1. Ad IDs

- [ ] Create the AdMob app and the banner unit in the AdMob console.
- [ ] Set `NEXT_PUBLIC_ADMOB_APP_ID` in `apps/web/.env.local` (and in the deployment environment).
- [ ] Replace `NEXT_PUBLIC_ADMOB_BANNER_UNIT_PROD` with the real production unit — it currently reads
      `REPLACE_WITH_PROD_BANNER_UNIT`.
- [ ] Rebuild the web app so the `NEXT_PUBLIC_*` values are inlined.
- [ ] Confirm the banner renders for a free account and is absent for a premium account
      (`node scripts/e2e-smoke.mjs` covers both).
- [ ] If you would rather not show ads at all: set `NEXT_PUBLIC_ADS_ENABLED=false`.

## 2. Inbound email domain + webhook

- [ ] Add `inbox.trialguard.app` to your DNS (MX for the forwarding address, plus SPF/DKIM for the sending domain).
- [ ] Choose the provider (`INBOUND_EMAIL_PROVIDER=postmark|mailgun|sendgrid`) and set `INBOUND_EMAIL_SECRET` to the
      provider's inbound secret.
- [ ] Point the provider's inbound route at `https://<your-api-host>/webhooks/inbound-email`.
- [ ] Set `INBOUND_EMAIL_DOMAIN=inbox.trialguard.app` so new forwarding addresses use the live domain.
- [ ] Test with a real forwarded email and confirm a trial (or a `needs_review` item) appears.
- [ ] Confirm the signature check rejects a forged request (`curl` without the signature → 401).

## 3. Push certificates

- [ ] Generate a VAPID key pair: `npx web-push generate-vapid-keys`.
- [ ] Set `PUSH_PROVIDER=webpush`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`.
- [ ] Test that a reminder reaches the device and that tapping it opens the right trial.
- [ ] (Optional, native app later) `PUSH_PROVIDER=expo` + `EXPO_ACCESS_TOKEN`.

## 4. In-app purchase products

- [ ] Create the products in App Store Connect / Google Play Console:
      `com.trialguard.premium.monthly` ($2.99) and `com.trialguard.premium.yearly` ($19.99).
- [ ] Configure `IAP_PROVIDER=revenuecat` + `REVENUECAT_API_KEY` (or keep `mock` and wire the store SDKs).
- [ ] Map the store product ids to `PRODUCT_ID_MONTHLY` / `PRODUCT_ID_YEARLY` if they differ.
- [ ] Change the price display in `packages/shared/src/types.ts` (`PREMIUM_PRICES`) if the tiers change.

## 5. Legal text

- [ ] Have a lawyer review `/settings/privacy` and `/settings/terms` (files:
      `apps/web/src/app/settings/privacy/page.tsx`, `.../terms/page.tsx`).
- [ ] Put the real company name, contact address and jurisdiction in the text.
- [ ] Add the Apple/Google privacy-policy and terms URLs required by the stores.

## 6. Sandbox purchase

- [ ] Run a sandbox purchase from the paywall screen and confirm `users.premium_status = 'premium'` and a row in
      `subscriptions`.
- [ ] Run "Restore purchases" on a fresh install and confirm the entitlement comes back.
- [ ] Confirm the 4th active trial shows the paywall for a free account and that the ad disappears after the purchase.

## 7. Submit to stores

- [ ] Web app: deploy `apps/web` (Vercel or any Node host), set `NEXT_PUBLIC_API_BASE_URL` to the live API and rebuild.
- [ ] API: deploy `apps/api` (Node 20+), set `API_BASE_URL`, `WEB_ORIGINS`, `DATABASE_URL`, `DB_APP_ROLE=authenticated`,
      `AUTH_SECRET`, `CRON_SECRET`, `INBOUND_EMAIL_SECRET` — all strong and unique.
- [ ] Database: apply `packages/db/migrations/001_init.sql` to the production database, then `npm run seed`.
- [ ] Cron: schedule `POST /internal/cron/dispatch-reminders` with the `x-cron-secret` header every 5 minutes
      (Vercel Cron, Supabase pg_cron, GitHub Actions or any scheduler).
- [ ] PWA: verify the manifest, the service worker, the install prompt and the offline behaviour on a real phone.
- [ ] Store listing: screenshots, description, support URL, privacy URL.
- [ ] Final pass on the acceptance criteria in the README, then ship.

## Before you ship, quickly re-verify

- [ ] `npm install && npm run typecheck && npm run build && npm test` is green.
- [ ] `node scripts/e2e-smoke.mjs` passes with the real API and web app running.
- [ ] The 25 services' cancellation URLs, phone numbers and steps are re-checked against the providers' own pages
      (`packages/shared/src/services.ts`, `last_verified_at`).
- [ ] `AUTH_SECRET`, `CRON_SECRET` and `INBOUND_EMAIL_SECRET` are no longer the development defaults.
