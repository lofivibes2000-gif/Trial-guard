import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { z } from 'zod';

/**
 * Minimal .env loader so the API can be started without extra tooling.
 * Existing environment variables always win.
 */
export function loadDotEnv(paths: string[]): void {
  for (const path of paths) {
    if (!existsSync(path)) continue;
    const content = readFileSync(path, 'utf8');
    for (const line of content.split('\n')) {
      const match = line.match(/^\s*([A-Za-z0-9_]+)\s*=\s*(.*)$/);
      if (!match) continue;
      const key = match[1];
      let value = match[2].trim();
      if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
        value = value.slice(1, -1);
      }
      if (process.env[key] === undefined) process.env[key] = value;
    }
  }
}

export function defaultEnvPaths(): string[] {
  return [
    process.env.DOTENV_PATH ?? '',
    resolve(process.cwd(), '.env'),
    resolve(process.cwd(), '../../.env'),
  ].filter(Boolean);
}

const bool = (fallback: boolean) =>
  z
    .string()
    .optional()
    .transform((v) => (v === undefined || v === '' ? fallback : ['1', 'true', 'yes', 'on'].includes(v.toLowerCase())));

const int = (fallback: number) =>
  z
    .string()
    .optional()
    .transform((v) => (v === undefined || v === '' ? fallback : Number(v)))
    .pipe(z.number().int());

export interface AppEnv {
  nodeEnv: string;
  isProduction: boolean;
  port: number;
  host: string;
  webOrigins: string[];
  apiBaseUrl: string;
  auth: {
    secret: string;
    magicLinkTtlMinutes: number;
    sessionTtlDays: number;
    enableGoogleSignin: boolean;
    googleClientId: string | null;
  };
  database: {
    driver: 'auto' | 'pglite' | 'postgres';
    url: string | null;
    dataDir: string;
    appRole: string;
  };
  inboundEmail: {
    provider: 'mock' | 'postmark' | 'mailgun' | 'sendgrid';
    secret: string;
    domain: string;
    rateLimitPerMinute: number;
    rateLimitPerAddressPerHour: number;
  };
  mail: {
    provider: 'mock' | 'resend';
    from: string;
    resendApiKey: string | null;
  };
  push: {
    provider: 'mock' | 'webpush' | 'expo';
    vapidPublicKey: string | null;
    vapidPrivateKey: string | null;
    vapidSubject: string;
    expoAccessToken: string | null;
  };
  iap: {
    provider: 'mock' | 'revenuecat';
    revenuecatApiKey: string | null;
    productMonthly: string;
    productYearly: string;
  };
  supabase: {
    url: string | null;
    anonKey: string | null;
    serviceRoleKey: string | null;
  };
  cron: {
    secret: string;
    intervalMinutes: number;
  };
  freeTrialLimit: number;
}

const schema = z.object({
  NODE_ENV: z.string().default('development'),
  API_PORT: int(4000),
  API_HOST: z.string().default('0.0.0.0'),
  API_BASE_URL: z.string().default('http://localhost:4000'),
  WEB_ORIGINS: z.string().default('http://localhost:3000'),

  AUTH_SECRET: z.string().default('trialguard-dev-secret-change-me'),
  MAGIC_LINK_TTL_MINUTES: int(15),
  SESSION_TTL_DAYS: int(30),
  ENABLE_GOOGLE_SIGNIN: bool(false),
  GOOGLE_CLIENT_ID: z.string().optional(),

  DATABASE_DRIVER: z.enum(['auto', 'pglite', 'postgres']).default('auto'),
  DATABASE_URL: z.string().optional(),
  PGLITE_DATA_DIR: z.string().default('.pglite'),
  DB_APP_ROLE: z.string().default('app_user'),

  INBOUND_EMAIL_PROVIDER: z.enum(['mock', 'postmark', 'mailgun', 'sendgrid']).default('mock'),
  INBOUND_EMAIL_SECRET: z.string().default('trialguard-dev-inbound-secret'),
  INBOUND_EMAIL_DOMAIN: z.string().default('inbox.trialguard.app'),
  WEBHOOK_RATE_LIMIT_PER_MINUTE: int(30),
  WEBHOOK_RATE_LIMIT_PER_ADDRESS_PER_HOUR: int(20),

  MAIL_PROVIDER: z.enum(['mock', 'resend']).default('mock'),
  MAIL_FROM: z.string().default('TrialGuard <no-reply@trialguard.app>'),
  RESEND_API_KEY: z.string().optional(),

  PUSH_PROVIDER: z.enum(['mock', 'webpush', 'expo']).default('mock'),
  VAPID_PUBLIC_KEY: z.string().optional(),
  VAPID_PRIVATE_KEY: z.string().optional(),
  VAPID_SUBJECT: z.string().default('mailto:support@trialguard.app'),
  EXPO_ACCESS_TOKEN: z.string().optional(),

  IAP_PROVIDER: z.enum(['mock', 'revenuecat']).default('mock'),
  REVENUECAT_API_KEY: z.string().optional(),
  PRODUCT_ID_MONTHLY: z.string().default('com.trialguard.premium.monthly'),
  PRODUCT_ID_YEARLY: z.string().default('com.trialguard.premium.yearly'),

  SUPABASE_URL: z.string().optional(),
  SUPABASE_ANON_KEY: z.string().optional(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().optional(),

  CRON_SECRET: z.string().default('trialguard-dev-cron-secret'),
  CRON_INTERVAL_MINUTES: int(5),

  FREE_TRIAL_LIMIT: int(3),
});

export function loadEnv(source: NodeJS.ProcessEnv = process.env): AppEnv {
  if (source === process.env) loadDotEnv(defaultEnvPaths());
  const parsed = schema.parse(source);
  const isProduction = parsed.NODE_ENV === 'production';

  return {
    nodeEnv: parsed.NODE_ENV,
    isProduction,
    port: parsed.API_PORT,
    host: parsed.API_HOST,
    apiBaseUrl: parsed.API_BASE_URL,
    webOrigins: parsed.WEB_ORIGINS.split(',')
      .map((o) => o.trim())
      .filter(Boolean),
    auth: {
      secret: parsed.AUTH_SECRET,
      magicLinkTtlMinutes: parsed.MAGIC_LINK_TTL_MINUTES,
      sessionTtlDays: parsed.SESSION_TTL_DAYS,
      enableGoogleSignin: parsed.ENABLE_GOOGLE_SIGNIN,
      googleClientId: parsed.GOOGLE_CLIENT_ID ?? null,
    },
    database: {
      driver: parsed.DATABASE_DRIVER,
      url: parsed.DATABASE_URL ?? null,
      dataDir: parsed.PGLITE_DATA_DIR,
      appRole: parsed.DB_APP_ROLE,
    },
    inboundEmail: {
      provider: parsed.INBOUND_EMAIL_PROVIDER,
      secret: parsed.INBOUND_EMAIL_SECRET,
      domain: parsed.INBOUND_EMAIL_DOMAIN,
      rateLimitPerMinute: parsed.WEBHOOK_RATE_LIMIT_PER_MINUTE,
      rateLimitPerAddressPerHour: parsed.WEBHOOK_RATE_LIMIT_PER_ADDRESS_PER_HOUR,
    },
    mail: {
      provider: parsed.MAIL_PROVIDER,
      from: parsed.MAIL_FROM,
      resendApiKey: parsed.RESEND_API_KEY ?? null,
    },
    push: {
      provider: parsed.PUSH_PROVIDER,
      vapidPublicKey: parsed.VAPID_PUBLIC_KEY ?? null,
      vapidPrivateKey: parsed.VAPID_PRIVATE_KEY ?? null,
      vapidSubject: parsed.VAPID_SUBJECT,
      expoAccessToken: parsed.EXPO_ACCESS_TOKEN ?? null,
    },
    iap: {
      provider: parsed.IAP_PROVIDER,
      revenuecatApiKey: parsed.REVENUECAT_API_KEY ?? null,
      productMonthly: parsed.PRODUCT_ID_MONTHLY,
      productYearly: parsed.PRODUCT_ID_YEARLY,
    },
    supabase: {
      url: parsed.SUPABASE_URL ?? null,
      anonKey: parsed.SUPABASE_ANON_KEY ?? null,
      serviceRoleKey: parsed.SUPABASE_SERVICE_ROLE_KEY ?? null,
    },
    cron: {
      secret: parsed.CRON_SECRET,
      intervalMinutes: parsed.CRON_INTERVAL_MINUTES,
    },
    freeTrialLimit: parsed.FREE_TRIAL_LIMIT,
  };
}
