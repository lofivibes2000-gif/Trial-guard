import { describe, expect, it } from 'vitest';
import { ApiError } from '../src/lib/api';
import { activeBannerUnit, adConfig } from '../src/config/ads';

describe('api client', () => {
  it('flags a paywall response so the app can show the upgrade screen', () => {
    const error = new ApiError(402, { code: 'FREE_TRIAL_LIMIT', message: 'Free accounts can track 3 active trials.' });
    expect(error.isPaywall).toBe(true);
    expect(error.code).toBe('FREE_TRIAL_LIMIT');
  });

  it('does not treat other errors as a paywall', () => {
    expect(new ApiError(401, { code: 'UNAUTHORIZED' }).isPaywall).toBe(false);
    expect(new ApiError(500, {}).isPaywall).toBe(false);
  });
});

describe('ad configuration', () => {
  it('uses the public test unit outside production', () => {
    expect(activeBannerUnit).toBe(adConfig.bannerUnit.test);
  });

  it('never ships an empty ad unit', () => {
    expect(adConfig.bannerUnit.test.length).toBeGreaterThan(10);
    expect(adConfig.bannerUnit.prod.length).toBeGreaterThan(10);
  });
});
