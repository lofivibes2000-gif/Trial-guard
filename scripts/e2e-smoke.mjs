import { chromium } from '/usr/local/lib/node_modules/playwright/index.mjs';

const EXEC = '/root/.cache/ms-playwright/chromium-1243/chrome-linux/chrome';
const BASE = 'http://localhost:3000';

const steps = [];
function step(name, ok, extra = '') {
  steps.push({ name, ok, extra });
  console.log(`${ok ? 'PASS' : 'FAIL'} — ${name}${extra ? ` (${extra})` : ''}`);
}

const browser = await chromium.launch({ executablePath: EXEC, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
const page = await context.newPage();

const consoleErrors = [];
page.on('console', (msg) => {
  if (msg.type() === 'error') consoleErrors.push(msg.text());
});
page.on('pageerror', (err) => consoleErrors.push(`pageerror: ${err.message}`));

const email = `e2e-${Date.now()}@trialguard.app`;

try {
  // 1. Landing
  await page.goto(`${BASE}/`, { waitUntil: 'networkidle' });
  step('landing page renders the promise', (await page.textContent('body')).includes('Never get'));

  // 2. Onboarding — 3 slides
  await page.click('text=Get started');
  await page.waitForURL('**/onboarding');
  step('onboarding opens', page.url().includes('/onboarding'));

  await page.click('text=Next');
  await page.waitForTimeout(400);
  await page.click('text=Next');
  await page.waitForTimeout(400);
  const createAccount = await page.$('text=Create my account');
  step('onboarding has 3 slides and ends with a CTA', Boolean(createAccount));

  // 3. Auth
  await createAccount.click();
  await page.waitForURL('**/auth');
  await page.fill('#email', email);
  await page.click('text=Send sign-in link');
  await page.waitForSelector('text=Check your inbox', { timeout: 15000 });
  step('magic link sent', true, email);

  // 4. Verify the link (mock mail returns the link in the page)
  const link = await page.getAttribute('a.btn', 'href');
  await page.goto(link, { waitUntil: 'networkidle' });
  await page.waitForURL('**/dashboard', { timeout: 20000 });
  step('sign-in lands on the dashboard', page.url().includes('/dashboard'));

  // 5. Empty state
  await page.waitForSelector('text=Add your first trial', { timeout: 15000 });
  step('empty state invites the first trial', true);

  // 6. Add a trial
  await page.click('text=Add your first trial >> xpath=..//a[contains(text(), "Add a trial")]');
  await page.waitForURL('**/add');
  await page.click('button.preset:has-text("Netflix")');
  await page.fill('#amount', '15.49');
  const endValue = await page.inputValue('#end');
  const countdownPreview = await page.textContent('.field__hint');
  step('add form shows a live countdown preview', Boolean(endValue) && /left/.test(countdownPreview ?? ''), countdownPreview?.trim());

  await page.click('text=Save trial');
  await page.waitForURL('**/dashboard', { timeout: 20000 });
  await page.waitForSelector('.countdown', { timeout: 15000 });
  const countdown = (await page.textContent('.countdown'))?.trim();
  const cardTitle = (await page.textContent('.card__title'))?.trim();
  step('trial appears on the dashboard with a countdown', countdown?.length > 0, `"${cardTitle}" → "${countdown}"`);

  // 7. Trial detail + cancel flow
  await page.click('text=Open >> nth=0');
  await page.waitForURL('**/trial/**');
  await page.waitForSelector('.countdown');
  const detailCountdown = (await page.textContent('.countdown'))?.trim();
  step('trial detail shows the countdown', Boolean(detailCountdown), detailCountdown ?? '');

  await page.click('text=Mark as cancelled');
  await page.waitForSelector('text=Marked as cancelled', { timeout: 15000 });
  step('mark as cancelled confirms and stops reminders', true);

  // 8. Free limit → paywall (trial 1 is cancelled, so 3 active + 1 = paywall)
  for (const service of ['Spotify', 'Adobe', 'Amazon Prime']) {
    await page.goto(`${BASE}/add`, { waitUntil: 'networkidle' });
    await page.click(`button.preset:has-text("${service}")`);
    await page.click('text=Save trial');
    await page.waitForURL('**/dashboard', { timeout: 20000 });
  }
  await page.goto(`${BASE}/add`, { waitUntil: 'networkidle' });
  await page.fill('#service', 'Hulu');
  await page.click('text=Save trial');
  await page.waitForSelector('text=TrialGuard Premium', { timeout: 15000 });
  step('the 4th active trial triggers the paywall', true);

  // 9. Ad banner for free users
  await page.goto(`${BASE}/dashboard`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(800);
  const adVisible = await page.isVisible('.ad');
  step('banner ad renders for a free account', adVisible);

  await page.screenshot({ path: 'docs/screenshot-dashboard.png', fullPage: true });

  // 10. Settings + forwarding address
  await page.goto(`${BASE}/settings`, { waitUntil: 'networkidle' });
  await page.waitForSelector('text=Your address', { timeout: 15000 });
  const forwarding = await page
    .locator('.list__item', { hasText: 'Your address' })
    .locator('.list__value')
    .textContent();
  step('settings shows the forwarding address', /u_[a-z0-9]+@inbox\.trialguard\.app/.test(forwarding ?? ''), forwarding?.trim());

  // 11. CSV export
  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 15000 }),
    page.click('text=Download'),
  ]);
  step('CSV export downloads', (await download.suggestedFilename()).endsWith('.csv'), await download.suggestedFilename());

  // 12. Premium purchase removes the ad
  await page.goto(`${BASE}/paywall`, { waitUntil: 'networkidle' });
  await page.click('text=Go yearly');
  await page.waitForSelector('text=Premium is active', { timeout: 15000 });
  await page.goto(`${BASE}/dashboard`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(800);
  const adAfterPremium = await page.isVisible('.ad');
  step('no banner ad for a premium account', !adAfterPremium);

  await page.screenshot({ path: 'docs/screenshot-premium.png', fullPage: true });
} catch (err) {
  step(`run crashed: ${err.message}`, false);
  await page.screenshot({ path: 'docs/screenshot-error.png', fullPage: true }).catch(() => undefined);
}

console.log('\nconsole errors:', consoleErrors.length ? consoleErrors.slice(0, 6) : 'none');
const failed = steps.filter((s) => !s.ok);
console.log(`\n${steps.length - failed.length}/${steps.length} steps passed`);
await browser.close();
process.exit(failed.length ? 1 : 0);
