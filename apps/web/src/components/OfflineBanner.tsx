'use client';

import { useOnline } from '@/lib/useOnline';

/** Every screen shows this when the device is offline. */
export default function OfflineBanner() {
  const online = useOnline();
  if (online) return null;
  return (
    <div className="banner banner--warn" style={{ margin: '12px 18px 0', borderRadius: 14 }}>
      You are offline. Changes will not save until the connection is back.
    </div>
  );
}
