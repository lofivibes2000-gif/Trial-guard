import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import pg from 'pg';

const { Pool } = pg;

/**
 * Walks up to the monorepo root (the package.json that declares the
 * workspaces), so a relative data directory always means the same place no
 * matter which workspace the command was started from.
 */
export function resolveRepoRoot(start: string = process.cwd()): string {
  let dir = resolve(start);
  for (;;) {
    const manifest = resolve(dir, 'package.json');
    if (existsSync(manifest)) {
      try {
        const pkg = JSON.parse(readFileSync(manifest, 'utf8')) as { workspaces?: unknown };
        if (pkg.workspaces) return dir;
      } catch {
        // ignore an unreadable manifest and keep walking up
      }
    }
    const parent = dirname(dir);
    if (parent === dir) return resolve(start);
    dir = parent;
  }
}

/** Resolves a data directory against the monorepo root. */
export function resolveDataDir(dataDir: string): string {
  return resolve(resolveRepoRoot(), dataDir);
}

export type DbDriver = 'pglite' | 'postgres';

export interface QueryResult<T = Record<string, unknown>> {
  rows: T[];
  rowCount: number;
}

export interface Queryable {
  query<T = Record<string, unknown>>(sql: string, params?: readonly unknown[]): Promise<QueryResult<T>>;
  exec(sql: string): Promise<void>;
}

export interface Db extends Queryable {
  readonly driver: DbDriver;
  /** Runs `fn` inside a transaction. */
  tx<T>(fn: (tx: Queryable) => Promise<T>): Promise<T>;
  /**
   * Runs `fn` inside a transaction bound to `userId`, with Postgres row-level
   * security switched on: the role is downgraded to the unprivileged app role
   * and the JWT claims are set, so RLS policies apply exactly as they do in
   * production on Supabase.
   */
  asUser<T>(userId: string, fn: (tx: Queryable) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

export interface CreateDbOptions {
  driver?: 'auto' | 'pglite' | 'postgres';
  databaseUrl?: string | undefined;
  /** Directory for the PGlite data files; omit for an in-memory database. */
  dataDir?: string | undefined;
  /** Unprivileged role used while running user-scoped statements. */
  appRole?: string;
}

const DEFAULT_APP_ROLE = 'app_user';

function assertRole(role: string): string {
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(role)) {
    throw new Error(`Invalid app role: ${role}`);
  }
  return role;
}

class PgliteDb implements Db {
  readonly driver: DbDriver = 'pglite';

  constructor(
    private readonly pg: PGlite,
    private readonly appRole: string,
  ) {}

  async query<T = Record<string, unknown>>(sql: string, params: readonly unknown[] = []): Promise<QueryResult<T>> {
    const res = await this.pg.query(sql, params as never[]);
    const rows = (res?.rows ?? []) as T[];
    return { rows, rowCount: res?.affectedRows ?? rows.length };
  }

  async exec(sql: string): Promise<void> {
    await this.pg.exec(sql);
  }

  async tx<T>(fn: (tx: Queryable) => Promise<T>): Promise<T> {
    await this.pg.query('BEGIN');
    try {
      const out = await fn(this);
      await this.pg.query('COMMIT');
      return out;
    } catch (err) {
      await this.pg.query('ROLLBACK');
      throw err;
    }
  }

  async asUser<T>(userId: string, fn: (tx: Queryable) => Promise<T>): Promise<T> {
    await this.pg.query('BEGIN');
    try {
      await this.pg.query(`select set_config('request.jwt.claims', $1, true)`, [
        JSON.stringify({ sub: userId, role: 'authenticated' }),
      ]);
      await this.pg.query(`set local role ${assertRole(this.appRole)}`);
      const out = await fn(this);
      await this.pg.query('COMMIT');
      return out;
    } catch (err) {
      await this.pg.query('ROLLBACK');
      throw err;
    }
  }

  async close(): Promise<void> {
    await this.pg.close();
  }
}

class PostgresDb implements Db {
  readonly driver: DbDriver = 'postgres';

  constructor(
    private readonly pool: InstanceType<typeof Pool>,
    private readonly appRole: string,
  ) {}

  async query<T = Record<string, unknown>>(sql: string, params: readonly unknown[] = []): Promise<QueryResult<T>> {
    const res = await this.pool.query(sql, params as never[]);
    return { rows: res.rows as T[], rowCount: res.rowCount ?? res.rows.length };
  }

  async exec(sql: string): Promise<void> {
    await this.pool.query(sql);
  }

  private async withClient<T>(fn: (client: pg.PoolClient) => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    try {
      return await fn(client);
    } finally {
      client.release();
    }
  }

  async tx<T>(fn: (tx: Queryable) => Promise<T>): Promise<T> {
    return this.withClient(async (client) => {
      await client.query('BEGIN');
      try {
        const out = await fn({
          query: async (sql, params = []) => {
            const res = await client.query(sql, params as never[]);
            return { rows: res.rows as never[], rowCount: res.rowCount ?? res.rows.length };
          },
          exec: async (sql) => {
            await client.query(sql);
          },
        });
        await client.query('COMMIT');
        return out;
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      }
    });
  }

  async asUser<T>(userId: string, fn: (tx: Queryable) => Promise<T>): Promise<T> {
    return this.withClient(async (client) => {
      await client.query('BEGIN');
      try {
        await client.query(`select set_config('request.jwt.claims', $1, true)`, [
          JSON.stringify({ sub: userId, role: 'authenticated' }),
        ]);
        await client.query(`set local role ${assertRole(this.appRole)}`);
        const out = await fn({
          query: async (sql, params = []) => {
            const res = await client.query(sql, params as never[]);
            return { rows: res.rows as never[], rowCount: res.rowCount ?? res.rows.length };
          },
          exec: async (sql) => {
            await client.query(sql);
          },
        });
        await client.query('COMMIT');
        return out;
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      }
    });
  }

  async close(): Promise<void> {
    await this.pool.end();
  }
}

export async function createDb(options: CreateDbOptions = {}): Promise<Db> {
  const appRole = assertRole(options.appRole ?? DEFAULT_APP_ROLE);
  const driver = options.driver ?? 'auto';
  const resolved: DbDriver =
    driver === 'auto' ? (options.databaseUrl ? 'postgres' : 'pglite') : driver;

  if (resolved === 'postgres') {
    if (!options.databaseUrl) {
      throw new Error('DATABASE_URL is required when the postgres driver is selected.');
    }
    const pool = new Pool({
      connectionString: options.databaseUrl,
      max: 10,
      // Supabase's pooler wants TLS off for the transaction pooler; direct
      // connections use the certificate from the project settings.
      ssl: options.databaseUrl.includes('localhost') || options.databaseUrl.includes('127.0.0.1')
        ? undefined
        : { rejectUnauthorized: false },
    });
    return new PostgresDb(pool, appRole);
  }

  const pg = options.dataDir ? new PGlite(options.dataDir) : new PGlite();
  return new PgliteDb(pg, appRole);
}

/** In-memory database — used by the test-suite. */
export async function createInMemoryDb(appRole: string = DEFAULT_APP_ROLE): Promise<Db> {
  return createDb({ driver: 'pglite', appRole });
}
