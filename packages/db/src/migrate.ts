import { readdir, readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Db } from './client.js';

async function findMigrationsDir(): Promise<string> {
  const here = dirname(fileURLToPath(import.meta.url));
  const candidates = [resolve(here, 'migrations'), resolve(here, '..', 'migrations')];
  for (const candidate of candidates) {
    try {
      const entries = await readdir(candidate);
      if (entries.some((f) => f.endsWith('.sql'))) return candidate;
    } catch {
      // try the next candidate
    }
  }
  throw new Error(`Could not locate the migrations directory (looked in: ${candidates.join(', ')})`);
}

/** Applies every pending .sql migration. Returns the versions that ran. */
export async function runMigrations(db: Db): Promise<string[]> {
  const dir = await findMigrationsDir();
  const files = (await readdir(dir)).filter((f) => f.endsWith('.sql')).sort();

  await db.exec(`
    create table if not exists schema_migrations (
      version text primary key,
      applied_at timestamptz not null default now()
    );
  `);

  const appliedRows = await db.query<{ version: string }>('select version from schema_migrations');
  const applied = new Set(appliedRows.rows.map((r) => r.version));

  const ran: string[] = [];
  for (const file of files) {
    if (applied.has(file)) continue;
    const sql = await readFile(resolve(dir, file), 'utf8');
    await db.exec(sql);
    await db.query('insert into schema_migrations (version) values ($1)', [file]);
    ran.push(file);
  }
  return ran;
}
