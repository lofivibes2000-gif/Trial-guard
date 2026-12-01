#!/usr/bin/env node
/**
 * Local database CLI.
 *   npm run migrate -w @trialguard/db     → apply pending migrations
 *   npm run seed -w @trialguard/db         → apply migrations + seed services
 */
import { createDb, resolveDataDir } from './client.js';
import { runMigrations } from './migrate.js';
import { seedCancellationInstructions, seedDemoUser } from './seed.js';

const command = process.argv[2] ?? 'all';

const db = await createDb({
  driver: (process.env.DATABASE_DRIVER as 'auto' | 'pglite' | 'postgres') ?? 'auto',
  databaseUrl: process.env.DATABASE_URL,
  dataDir: process.env.DATABASE_URL ? undefined : resolveDataDir(process.env.PGLITE_DATA_DIR ?? '.pglite'),
  appRole: process.env.DB_APP_ROLE ?? 'app_user',
});

const ran = await runMigrations(db);
console.log(ran.length ? `migrations applied: ${ran.join(', ')}` : 'database already up to date');

if (command === 'seed' || command === 'all') {
  const count = await seedCancellationInstructions(db);
  console.log(`seeded ${count} cancellation instruction sets`);
  if (process.env.SEED_DEMO_USER !== 'false') {
    const demo = await seedDemoUser(db);
    console.log(`demo account ready: ${demo.email}`);
  }
}

await db.close();
