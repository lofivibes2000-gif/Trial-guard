/**
 * The 25 services TrialGuard ships cancellation instructions for.
 *
 * Cancellation URLs and support phone numbers are best-effort public values.
 * Every entry carries a `last_verified_at` stamp so the launch checklist can
 * confirm them against the provider's own page before shipping (see
 * LAUNCH_CHECKLIST.md). Phones we could not verify are left `null` and the
 * help-centre route is listed in `steps` instead of inventing a number.
 */

export interface ServiceSeed {
  service_name: string;
  url: string | null;
  phone: string | null;
  steps: string[];
  aliases: string[];
  last_verified_at: string;
}

const VERIFIED_AT = '2026-01-15';

export const SERVICE_SEEDS: ServiceSeed[] = [
  {
    service_name: 'Netflix',
    url: 'https://www.netflix.com/cancelplan',
    phone: '1-866-579-7173',
    steps: [
      'Open the Netflix cancellation page above while signed in.',
      'Account → Membership → Cancel Membership, then confirm.',
      'Keep the confirmation email — the plan stays active until the period ends.',
    ],
    aliases: ['netflix', 'netflix.com', 'netflix basic', 'netflix standard', 'netflix premium'],
    last_verified_at: VERIFIED_AT,
  },
  {
    service_name: 'Spotify',
    url: 'https://www.spotify.com/account/subscription/',
    phone: '1-877-778-1161',
    steps: [
      'Go to Account → Manage plan.',
      'Under Premium, choose Cancel plan and confirm at the end of the month.',
      'Spotify Premium stays active until the paid period runs out.',
    ],
    aliases: ['spotify', 'spotify premium', 'spotify music'],
    last_verified_at: VERIFIED_AT,
  },
  {
    service_name: 'Adobe',
    url: 'https://account.adobe.com/plans',
    phone: '1-800-865-1866',
    steps: [
      'Sign in to the Adobe account page and open Plans.',
      'Choose Cancel your plan under the product you started.',
      'Creative Cloud plans: the annual plan can be cancelled from account.adobe.com.',
    ],
    aliases: ['adobe', 'adobe creative cloud', 'creative cloud', 'acrobat', 'photoshop'],
    last_verified_at: VERIFIED_AT,
  },
  {
    service_name: 'Amazon Prime',
    url: 'https://www.amazon.com/hz5/yourmembershipandsubscriptions',
    phone: null,
    steps: [
      'Open Your Memberships & Subscriptions on Amazon.',
      'Prime membership → Manage membership → End membership.',
      'Amazon Prime can also be cancelled from a phone using the Amazon app.',
    ],
    aliases: ['amazon prime', 'prime video', 'amazon', 'prime membership'],
    last_verified_at: VERIFIED_AT,
  },
  {
    service_name: 'Apple Music',
    url: 'https://music.apple.com/account/subscriptions',
    phone: '1-800-275-2273',
    steps: [
      'Open Apple Music → Settings → Manage Subscription.',
      'Tap Cancel Subscription, then confirm.',
      'Apple device: Settings → [your name] → Subscriptions → Apple Music.',
    ],
    aliases: ['apple music', 'itunes', 'apple one'],
    last_verified_at: VERIFIED_AT,
  },
  {
    service_name: 'YouTube Premium',
    url: 'https://www.youtube.com/paid_memberships',
    phone: null,
    steps: [
      'Open YouTube paid memberships with the account you signed up with.',
      'Select the membership → Cancel membership.',
      'Google One bundles YouTube Premium — cancel from Google One settings.',
    ],
    aliases: ['youtube premium', 'youtube', 'yt premium'],
    last_verified_at: VERIFIED_AT,
  },
  {
    service_name: 'Hulu',
    url: 'https://www.hulu.com/account/subscriptions',
    phone: null,
    steps: [
      'Open the Hulu account page → Subscriptions.',
      'Choose Cancel Subscription and confirm.',
      'Hulu without ads can be cancelled from the same screen.',
    ],
    aliases: ['hulu', 'hulu with no ads', 'disney hulu'],
    last_verified_at: VERIFIED_AT,
  },
  {
    service_name: 'Disney+',
    url: 'https://www.disneyplus.com/account/subscriptions',
    phone: null,
    steps: [
      'Open the Disney+ account page → Manage Subscription.',
      'Choose Cancel Subscription.',
      'Bundled plans (Disney+ with ESPN etc.) are cancelled from the bundle page.',
    ],
    aliases: ['disney+', 'disney plus', 'disney'],
    last_verified_at: VERIFIED_AT,
  },
  {
    service_name: 'HBO Max',
    url: 'https://www.max.com/cancel',
    phone: null,
    steps: [
      'Open the Max cancellation page and sign in.',
      'Choose a cancellation reason, then Cancel my subscription.',
      'Access through a TV provider must be cancelled with that provider.',
    ],
    aliases: ['hbo max', 'max', 'hbo'],
    last_verified_at: VERIFIED_AT,
  },
  {
    service_name: 'Audible',
    url: 'https://www.audible.com/account/cancellation',
    phone: null,
    steps: [
      'Open the Audible account cancellation page.',
      'Choose Cancel Membership and confirm.',
      'Monthly plans cancel immediately; annual plans cancel at renewal.',
    ],
    aliases: ['audible', 'audible premium', 'amazon audible'],
    last_verified_at: VERIFIED_AT,
  },
  {
    service_name: 'Kindle Unlimited',
    url: 'https://www.amazon.com/hz5/yourmembershipandsubscriptions',
    phone: null,
    steps: [
      'Open Your Memberships & Subscriptions on Amazon.',
      'Kindle Unlimited → Cancel membership.',
      'Recurring charges stop; you keep access until the period ends.',
    ],
    aliases: ['kindle unlimited', 'kindle', 'amazon kindle'],
    last_verified_at: VERIFIED_AT,
  },
  {
    service_name: 'Notion',
    url: 'https://www.notion.so/settings/plans',
    phone: null,
    steps: [
      'Open Notion Settings → Plans.',
      'Switch to the Free plan (downgrade) to stop future billing.',
      'Paid plans cancel at the end of the current billing cycle.',
    ],
    aliases: ['notion', 'notion ai', 'notion plus'],
    last_verified_at: VERIFIED_AT,
  },
  {
    service_name: 'Canva',
    url: 'https://www.canva.com/settings/billing',
    phone: null,
    steps: [
      'Open Canva → Account settings → Billing & plans.',
      'Choose Cancel plan and pick a reason to cancel.',
      'Canva Pro remains active until the paid period ends.',
    ],
    aliases: ['canva', 'canva pro', 'canva team'],
    last_verified_at: VERIFIED_AT,
  },
  {
    service_name: 'Grammarly',
    url: 'https://www.grammarly.com/settings/subscription',
    phone: '1-800-298-2717',
    steps: [
      'Open Grammarly Settings → Subscription.',
      'Choose Cancel subscription and confirm.',
      'Paying through Apple or Google Play? Cancel in that store instead.',
    ],
    aliases: ['grammarly', 'grammarly premium', 'grammarly pro'],
    last_verified_at: VERIFIED_AT,
  },
  {
    service_name: 'Duolingo',
    url: 'https://www.duolingo.com/settings',
    phone: null,
    steps: [
      'Open Duolingo Settings → Subscription.',
      'Choose the Free plan or Cancel subscription.',
      'Super Duolingo renews monthly unless cancelled.',
    ],
    aliases: ['duolingo', 'super duolingo', 'duolingo plus'],
    last_verified_at: VERIFIED_AT,
  },
  {
    service_name: 'LinkedIn Premium',
    url: 'https://www.linkedin.com/premium/settings',
    phone: null,
    steps: [
      'Open LinkedIn Premium settings and choose Cancel subscription.',
      'Premium stays active until the end of the billing month.',
      'Career subscriptions are cancelled the same way.',
    ],
    aliases: ['linkedin premium', 'linkedin', 'linkedin learning'],
    last_verified_at: VERIFIED_AT,
  },
  {
    service_name: 'Microsoft 365',
    url: 'https://account.microsoft.com/services',
    phone: '1-800-642-7676',
    steps: [
      'Sign in to the Microsoft account services page.',
      'Open the subscription → Cancel subscription.',
      'Free trial conversion: cancel before the renewal date shown on the account page.',
    ],
    aliases: ['microsoft 365', 'office 365', 'microsoft office', 'm365'],
    last_verified_at: VERIFIED_AT,
  },
  {
    service_name: 'Google One',
    url: 'https://one.google.com/settings',
    phone: null,
    steps: [
      'Open Google One → Settings → Cancel membership.',
      'Confirm cancellation; you keep access until the period ends.',
      'Storage downgrades to the free tier at the end of the cycle.',
    ],
    aliases: ['google one', 'google storage', 'google one premium'],
    last_verified_at: VERIFIED_AT,
  },
  {
    service_name: 'Dropbox',
    url: 'https://www.dropbox.com/account/plan',
    phone: null,
    steps: [
      'Open the Dropbox plan page → Cancel Dropbox.',
      'Confirm the downgrade to the free plan.',
      'Paid plans cancel at the end of the billing cycle.',
    ],
    aliases: ['dropbox', 'dropbox plus', 'dropbox pro'],
    last_verified_at: VERIFIED_AT,
  },
  {
    service_name: 'iCloud+',
    url: 'https://www.icloud.com/settings',
    phone: '1-800-275-2273',
    steps: [
      'Apple device: Settings → [your name] → Subscriptions → iCloud+ → Cancel Subscription.',
      'On the web: sign in to icloud.com/settings and cancel the plan.',
      'Storage drops to the free tier at the end of the period.',
    ],
    aliases: ['icloud+', 'icloud', 'icloud plus', 'icloud storage'],
    last_verified_at: VERIFIED_AT,
  },
  {
    service_name: 'NordVPN',
    url: 'https://nordaccount.com/subscription',
    phone: null,
    steps: [
      'Open the NordAccount subscription page.',
      'Choose Cancel subscription and confirm.',
      'Access continues until the end of the current billing period.',
    ],
    aliases: ['nordvpn', 'nord vpn'],
    last_verified_at: VERIFIED_AT,
  },
  {
    service_name: 'ExpressVPN',
    url: 'https://www.expressvpn.com/myaccount',
    phone: null,
    steps: [
      'Open the ExpressVPN account page.',
      'Choose Cancel subscription and confirm.',
      'A refund is usually issued for unused time — check the confirmation email.',
    ],
    aliases: ['expressvpn', 'express vpn'],
    last_verified_at: VERIFIED_AT,
  },
  {
    service_name: 'Skillshare',
    url: 'https://www.skillshare.com/settings/billing',
    phone: null,
    steps: [
      'Open Skillshare Settings → Billing & Payments.',
      'Choose Cancel membership and confirm.',
      'Annual plans cancel at renewal, monthly plans immediately.',
    ],
    aliases: ['skillshare'],
    last_verified_at: VERIFIED_AT,
  },
  {
    service_name: 'MasterClass',
    url: 'https://www.masterclass.com/account/subscription',
    phone: null,
    steps: [
      'Open MasterClass Account → Subscription.',
      'Choose Cancel membership and confirm.',
      'You keep access until the end of the paid period.',
    ],
    aliases: ['masterclass', 'master class'],
    last_verified_at: VERIFIED_AT,
  },
  {
    service_name: 'Calm',
    url: 'https://www.calm.com/account/subscription',
    phone: null,
    steps: [
      'Open the Calm account page → Subscription.',
      'Choose Cancel subscription and confirm.',
      'Annual Calm Premium stays active until the period ends.',
    ],
    aliases: ['calm', 'calm premium'],
    last_verified_at: VERIFIED_AT,
  },
];

/** Quick presets offered on the "Add trial" form. */
export const QUICK_PRESETS = ['Netflix', 'Spotify', 'Adobe', 'Amazon Prime'] as const;

export function findServiceSeed(name: string): ServiceSeed | undefined {
  const needle = name.trim().toLowerCase();
  return SERVICE_SEEDS.find(
    (s) => s.service_name.toLowerCase() === needle || s.aliases.some((a) => a === needle),
  );
}
