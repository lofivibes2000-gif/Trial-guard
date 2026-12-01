'use client';

import { useEffect } from 'react';
import { activeBannerUnit, adConfig, hasRealAdConfig } from '@/config/ads';
import { apiPost } from '@/lib/api';
import { useSession } from '@/lib/session';

/**
 * Dashboard banner for free accounts.
 *
 * Premium accounts never see an ad, and the ad is not rendered on the add-trial
 * form or the cancellation screen.
 */
export default function AdBanner({ placement = 'dashboard_banner' }: { placement?: string }) {
  const { premium, user } = useSession();

  useEffect(() => {
    if (premium || !user || !adConfig.enabled) return;
    // Record the impression for the ad_events table.
    void apiPost('/api/ads/events', { placement, event_type: 'impression' }).catch(() => undefined);
  }, [premium, user, placement]);

  if (premium || !adConfig.enabled) return null;

  return (
    <div className="ad">
      <div className="ad__label">Sponsored</div>
      {hasRealAdConfig ? (
        <ins
          className="adsbygoogle"
          style={{ display: 'block' }}
          data-ad-client={adConfig.appId}
          data-ad-slot={activeBannerUnit}
          data-ad-format="auto"
          data-full-width-responsive="true"
        />
      ) : (
        <div className="ad__slot">
          Ad slot · {activeBannerUnit}
          <span className="muted" style={{ marginLeft: 8 }}>
            (placeholder — no ad network loaded)
          </span>
        </div>
      )}
    </div>
  );
}
