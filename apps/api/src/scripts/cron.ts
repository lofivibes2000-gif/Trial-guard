/**
 * Runs one dispatch cycle from the command line — useful for local checks and
 * for platforms that prefer a cron process over an HTTP trigger.
 *
 *   npm run cron -w @trialguard/api
 */
import { buildServer } from '../server.js';
import { loadEnv } from '../env.js';

const env = loadEnv();
const { app, db } = await buildServer({ env });

try {
  const result = await app.inject({
    method: 'POST',
    url: '/internal/cron/dispatch-reminders',
    headers: { 'x-cron-secret': env.cron.secret },
  });
  const body = JSON.parse(result.body) as { due: number; sent: number; failed: number };
  console.log(`reminders due: ${body.due}, sent: ${body.sent}, failed: ${body.failed}`);
} finally {
  await app.close();
  await db.close();
}
