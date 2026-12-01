import { describe, expect, it } from 'vitest';
import { needsReview, parseTrialEmail, stripHtml } from '../src/parser/index.js';

describe('rules-based trial email parser', () => {
  it('extracts service, date, amount and cancellation link', () => {
    const parsed = parseTrialEmail({
      subject: 'Your Netflix free trial ends soon',
      from: 'no-reply@netflix.com',
      body: 'Your Netflix trial ends on December 24, 2027 at 11:59 PM. You will be charged $15.49 unless you cancel. Cancel here: https://www.netflix.com/cancelplan',
    });

    expect(parsed.service_name).toBe('Netflix');
    expect(parsed.charge_amount).toBeCloseTo(15.49);
    expect(parsed.currency).toBe('USD');
    expect(parsed.cancellation_url).toBe('https://www.netflix.com/cancelplan');
    expect(parsed.trial_end_at).toBeTruthy();
    expect(new Date(parsed.trial_end_at as string).getFullYear()).toBe(2027);
    expect(new Date(parsed.trial_end_at as string).getMonth()).toBe(11);
    expect(new Date(parsed.trial_end_at as string).getDate()).toBe(24);
    expect(parsed.confidence).toBeGreaterThan(0.65);
    expect(needsReview(parsed)).toBe(false);
  });

  it('scores a vague email as low confidence', () => {
    const parsed = parseTrialEmail({ subject: 'Hello', from: 'hello@example.com', body: 'Thanks for your business.' });
    expect(parsed.confidence).toBeLessThan(0.65);
    expect(parsed.service_name).toBeNull();
    expect(needsReview(parsed)).toBe(true);
  });

  it('always needs review when there is no end date', () => {
    const parsed = parseTrialEmail({
      subject: 'Your Spotify premium plan',
      from: 'no-reply@spotify.com',
      body: 'You have a Spotify Premium subscription at $11.99 per month. Cancel at https://www.spotify.com/account/subscription/',
    });
    expect(parsed.service_name).toBe('Spotify');
    expect(parsed.trial_end_at).toBeNull();
    expect(needsReview(parsed)).toBe(true);
  });

  it('reads euro and pound amounts', () => {
    expect(parseTrialEmail({ body: 'Your trial ends on 4 May 2028 and costs €9,99.' }).currency).toBe('EUR');
    expect(parseTrialEmail({ body: 'Your trial ends on 4 May 2028 and costs £4.99.' }).currency).toBe('GBP');
  });

  it('parses numeric dates', () => {
    const parsed = parseTrialEmail({ body: 'Trial ends on 03/14/2027 at 11:59 PM. Charge: $9.99.' });
    expect(parsed.trial_end_at).toBeTruthy();
    const date = new Date(parsed.trial_end_at as string);
    expect(date.getMonth()).toBe(2);
    expect(date.getDate()).toBe(14);
  });

  it('strips html and redacts addresses in the snippet', () => {
    const parsed = parseTrialEmail({
      body: '<p>Hi <b>john@example.com</b></p><p>Your trial ends on 4 May 2028.</p>',
    });
    expect(parsed.snippet).not.toContain('<');
    expect(parsed.snippet).not.toContain('john@example.com');
    expect(parsed.snippet).toContain('[email]');
  });

  it('never keeps more than a short snippet', () => {
    const long = 'Your trial ends on 4 May 2028. '.repeat(40);
    const parsed = parseTrialEmail({ body: long });
    expect(parsed.snippet.length).toBeLessThanOrEqual(161);
  });

  it('recognises the service from the sender domain', () => {
    const parsed = parseTrialEmail({ from: 'no-reply@hulu.com', body: 'Your trial ends on 4 May 2028.' });
    expect(parsed.service_name).toBe('Hulu');
  });
});

describe('html stripping', () => {
  it('removes scripts and keeps the text', () => {
    const text = stripHtml('<style>p{color:red}</style><script>alert(1)</script><p>Hello there</p>');
    expect(text).toContain('Hello there');
    expect(text).not.toContain('alert');
    expect(text).not.toContain('color:red');
  });
});
