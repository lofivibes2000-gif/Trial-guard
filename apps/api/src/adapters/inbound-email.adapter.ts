import { createHmac, timingSafeEqual } from 'node:crypto';
import type { AppEnv } from '../env.js';

export interface InboundEmail {
  to: string;
  from: string;
  subject: string;
  text: string;
  html: string;
}

export interface VerificationResult {
  ok: boolean;
  status: number;
  reason?: string;
}

export interface InboundEmailAdapter {
  readonly provider: string;
  verify(headers: Record<string, string | undefined>, rawBody: string): VerificationResult;
  parse(headers: Record<string, string | undefined>, rawBody: string, contentType?: string): InboundEmail;
}

function hexHmac(secret: string, payload: string): string {
  return createHmac('sha256', secret).update(payload).digest('hex');
}

function base64Hmac(secret: string, payload: string): string {
  return createHmac('sha256', secret).update(payload).digest('base64');
}

function constantTimeEquals(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

/** Signs a payload the way the mock provider expects — used by tests and docs. */
export function signPayload(secret: string, rawBody: string): string {
  return hexHmac(secret, rawBody);
}

function header(headers: Record<string, string | undefined>, name: string): string | undefined {
  const entry = Object.entries(headers).find(([key]) => key.toLowerCase() === name.toLowerCase());
  return entry?.[1];
}

/**
 * Mock provider — the same HMAC-SHA256 signature scheme as Postmark, but with
 * a hex digest and a `x-trialguard-signature` header, so the local webhook can
 * exercise the signature-verification path end to end.
 */
class MockInboundAdapter implements InboundEmailAdapter {
  readonly provider = 'mock';

  constructor(private readonly secret: string) {}

  verify(headers: Record<string, string | undefined>, rawBody: string): VerificationResult {
    const signature = header(headers, 'x-trialguard-signature');
    if (!signature) {
      return { ok: false, status: 401, reason: 'Missing x-trialguard-signature header.' };
    }
    if (!constantTimeEquals(signature, hexHmac(this.secret, rawBody))) {
      return { ok: false, status: 401, reason: 'Invalid signature.' };
    }
    return { ok: true, status: 200 };
  }

  parse(headers: Record<string, string | undefined>, rawBody: string, contentType?: string): InboundEmail {
    return parseGenericPayload(rawBody, contentType);
  }
}

/** Postmark inbound — `X-Postmark-Signature` is base64 HMAC-SHA256 of the body. */
class PostmarkInboundAdapter implements InboundEmailAdapter {
  readonly provider = 'postmark';

  constructor(private readonly secret: string) {}

  verify(headers: Record<string, string | undefined>, rawBody: string): VerificationResult {
    const signature = header(headers, 'x-postmark-signature');
    if (!signature) return { ok: false, status: 401, reason: 'Missing X-Postmark-Signature header.' };
    if (!constantTimeEquals(signature, base64Hmac(this.secret, rawBody))) {
      return { ok: false, status: 401, reason: 'Invalid signature.' };
    }
    return { ok: true, status: 200 };
  }

  parse(headers: Record<string, string | undefined>, rawBody: string, contentType?: string): InboundEmail {
    return parseGenericPayload(rawBody, contentType);
  }
}

/** Mailgun inbound — `X-Mailgun-Signature: t=<ts>,v1=<hex hmac of ts+body>`. */
class MailgunInboundAdapter implements InboundEmailAdapter {
  readonly provider = 'mailgun';

  constructor(
    private readonly secret: string,
    private readonly maxAgeSeconds = 300,
  ) {}

  verify(headers: Record<string, string | undefined>, rawBody: string): VerificationResult {
    const signature = header(headers, 'x-mailgun-signature');
    if (!signature) return { ok: false, status: 401, reason: 'Missing X-Mailgun-Signature header.' };
    const parts = Object.fromEntries(
      signature.split(',').map((part) => {
        const [k, ...rest] = part.trim().split('=');
        return [k, rest.join('=')];
      }),
    );
    const timestamp = Number(parts.t);
    const v1 = parts.v1;
    if (!timestamp || !v1) return { ok: false, status: 401, reason: 'Malformed X-Mailgun-Signature header.' };
    if (Math.abs(Date.now() / 1000 - timestamp) > this.maxAgeSeconds) {
      return { ok: false, status: 401, reason: 'Signature timestamp outside the allowed window.' };
    }
    if (!constantTimeEquals(v1, hexHmac(this.secret, `${timestamp}${rawBody}`))) {
      return { ok: false, status: 401, reason: 'Invalid signature.' };
    }
    return { ok: true, status: 200 };
  }

  parse(headers: Record<string, string | undefined>, rawBody: string, contentType?: string): InboundEmail {
    const fields = parseFields(rawBody, contentType);
    const email: InboundEmail = {
      to: fields.recipient ?? fields.to ?? '',
      from: fields.from ?? '',
      subject: fields.subject ?? '',
      text: fields.body ?? fields['body-plain'] ?? fields.text ?? '',
      html: fields['body-html'] ?? fields.html ?? '',
    };
    return email;
  }
}

/** SendGrid Inbound Parse — HTTP Basic auth with the provisioned key. */
class SendGridInboundAdapter implements InboundEmailAdapter {
  readonly provider = 'sendgrid';

  constructor(private readonly secret: string) {}

  verify(headers: Record<string, string | undefined>, _rawBody: string): VerificationResult {
    const auth = header(headers, 'authorization');
    if (!auth || !auth.toLowerCase().startsWith('basic ')) {
      return { ok: false, status: 401, reason: 'Missing Basic authorization header.' };
    }
    const decoded = Buffer.from(auth.slice(6).trim(), 'base64').toString('utf8');
    const expected = [`api:${this.secret}`, this.secret];
    if (!expected.some((value) => constantTimeEquals(decoded, value))) {
      return { ok: false, status: 401, reason: 'Invalid credentials.' };
    }
    return { ok: true, status: 200 };
  }

  parse(headers: Record<string, string | undefined>, rawBody: string, contentType?: string): InboundEmail {
    return parseGenericPayload(rawBody, contentType);
  }
}

function parseGenericPayload(rawBody: string, contentType?: string): InboundEmail {
  const fields = parseFields(rawBody, contentType);
  return {
    to: fields.to ?? fields.recipient ?? '',
    from: fields.from ?? fields.sender ?? '',
    subject: fields.subject ?? '',
    text: fields.text ?? fields.body ?? fields['body-plain'] ?? '',
    html: fields.html ?? fields['body-html'] ?? '',
  };
}

/** Accepts JSON, urlencoded and multipart bodies. */
function parseFields(rawBody: string, contentType?: string): Record<string, string> {
  const type = (contentType ?? '').toLowerCase();

  if (type.includes('multipart/form-data')) {
    const boundaryMatch = contentType?.match(/boundary="?([^";]+)"?/i);
    const boundary = boundaryMatch?.[1];
    if (!boundary) return {};
    return parseMultipart(rawBody, boundary);
  }

  if (type.includes('application/x-www-form-urlencoded')) {
    return Object.fromEntries(new URLSearchParams(rawBody).entries());
  }

  try {
    const parsed = JSON.parse(rawBody) as Record<string, unknown>;
    const out: Record<string, string> = {};
    for (const [key, value] of Object.entries(parsed)) {
      if (typeof value === 'string') out[key] = value;
      else if (value !== null && value !== undefined) out[key] = JSON.stringify(value);
    }
    return out;
  } catch {
    return {};
  }
}

/** Minimal multipart/form-data field extractor (text parts only). */
function parseMultipart(rawBody: string, boundary: string): Record<string, string> {
  const out: Record<string, string> = {};
  const parts = rawBody.split(`--${boundary}`);
  for (const part of parts) {
    const sepIndex = part.indexOf('\r\n\r\n');
    if (sepIndex === -1) continue;
    const rawHeaders = part.slice(0, sepIndex);
    const nameMatch = rawHeaders.match(/name="([^"]+)"/i);
    if (!nameMatch) continue;
    let value = part.slice(sepIndex + 4);
    value = value.replace(/\r\n$/, '').replace(/\r\n--$/, '');
    out[nameMatch[1]] = value;
  }
  return out;
}

export function createInboundEmailAdapter(env: AppEnv): InboundEmailAdapter {
  switch (env.inboundEmail.provider) {
    case 'postmark':
      return new PostmarkInboundAdapter(env.inboundEmail.secret);
    case 'mailgun':
      return new MailgunInboundAdapter(env.inboundEmail.secret);
    case 'sendgrid':
      return new SendGridInboundAdapter(env.inboundEmail.secret);
    default:
      return new MockInboundAdapter(env.inboundEmail.secret);
  }
}
