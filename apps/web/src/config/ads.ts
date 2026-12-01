/**
 * Ad configuration.
 *
 * Development uses the public Google test unit so nothing is billed and no
 * real traffic is sent. The production unit is a placeholder that must be
 * replaced before launch (see LAUNCH_CHECKLIST.md).
 */
export const adConfig = {
  enabled: process.env.NEXT_PUBLIC_ADS_ENABLED !== 'false',
  appId: process.env.NEXT_PUBLIC_ADMOB_APP_ID ?? '',
  bannerUnit: {
    test: process.env.NEXT_PUBLIC_ADMOB_BANNER_UNIT_TEST ?? 'ca-app-pub-3940256099942544/6300978111',
    prod: process.env.NEXT_PUBLIC_ADMOB_BANNER_UNIT_PROD ?? 'REPLACE_WITH_PROD_BANNER_UNIT',
  },
} as const;

export const isProduction = process.env.NODE_ENV === 'production';

export const activeBannerUnit = isProduction ? adConfig.bannerUnit.prod : adConfig.bannerUnit.test;

/** True when a real AdMob app id is configured (the script is only then loaded). */
export const hasRealAdConfig = Boolean(adConfig.appId) && !adConfig.appId.includes('REPLACE');
