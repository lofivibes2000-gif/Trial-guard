'use client';

import { useEffect } from 'react';

/** Registers the service worker that receives TrialGuard push reminders. */
export default function ServiceWorkerRegister() {
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    navigator.serviceWorker.register('/sw.js').catch(() => undefined);
  }, []);

  return null;
}
