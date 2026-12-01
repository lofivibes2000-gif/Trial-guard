'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useSession } from '@/lib/session';
import PaywallPanel from '@/components/PaywallPanel';

export default function PaywallPage() {
  const { user, status, refresh } = useSession();
  const router = useRouter();

  useEffect(() => {
    if (status === 'ready' && !user) router.replace('/auth');
  }, [status, user, router]);

  return (
    <div className="shell">
      <div className="topbar" style={{ padding: '4px 0 12px' }}>
        <h1>Premium</h1>
      </div>
      <PaywallPanel onPurchased={() => void refresh()} />
    </div>
  );
}
