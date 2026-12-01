import { randomBytes } from 'node:crypto';

export const FORWARDING_DOMAIN = 'inbox.trialguard.app';

/**
 * Builds the per-user forwarding address: `u_<token>@inbox.trialguard.app`.
 *
 * The token is an opaque public identifier — the internal user UUID is never
 * exposed in the address (see DECISIONS.md).
 */
export function buildForwardingAddress(domain: string = FORWARDING_DOMAIN): string {
  const token = randomBytes(8).toString('hex');
  return `u_${token}@${domain}`;
}

/** Extracts the public token from a forwarding address, or null when invalid. */
export function parseForwardingAddress(address: string | null | undefined, domain: string = FORWARDING_DOMAIN): string | null {
  if (!address) return null;
  const match = address.trim().toLowerCase().match(/^u_([a-z0-9]+)@(.+)$/);
  if (!match) return null;
  if (match[2] !== domain.toLowerCase()) return null;
  return match[1];
}
