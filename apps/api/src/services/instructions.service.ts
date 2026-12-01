import type { Db } from '@trialguard/db';
import type { CancellationInstructions } from '@trialguard/shared';
import type { InstructionsRow } from './rows.js';

export class InstructionsService {
  constructor(private readonly db: Db) {}

  async listAll(): Promise<CancellationInstructions[]> {
    const res = await this.db.query<InstructionsRow>(
      'select service_name, url, phone, steps_json, last_verified_at from cancellation_instructions order by service_name asc',
    );
    return res.rows.map(toInstructions);
  }

  async findByService(serviceName: string): Promise<CancellationInstructions | null> {
    const res = await this.db.query<InstructionsRow>(
      'select service_name, url, phone, steps_json, last_verified_at from cancellation_instructions where lower(service_name) = lower($1)',
      [serviceName.trim()],
    );
    const row = res.rows[0];
    return row ? toInstructions(row) : null;
  }
}

function toInstructions(row: InstructionsRow): CancellationInstructions {
  const steps = Array.isArray(row.steps_json) ? (row.steps_json as string[]) : [];
  return {
    service_name: row.service_name,
    url: row.url,
    phone: row.phone,
    steps: steps.map((s) => String(s)),
    last_verified_at:
      row.last_verified_at instanceof Date
        ? row.last_verified_at.toISOString()
        : row.last_verified_at ?? null,
  };
}
