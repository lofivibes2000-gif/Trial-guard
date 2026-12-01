import type { Metadata, Viewport } from 'next';
import './globals.css';
import { SessionProvider } from '@/lib/session';
import BottomNav from '@/components/BottomNav';
import OfflineBanner from '@/components/OfflineBanner';
import ServiceWorkerRegister from '@/components/ServiceWorkerRegister';

export const metadata: Metadata = {
  title: 'TrialGuard — never get surprise-charged again',
  description:
    'Add a free trial in under 20 seconds. Get reminded before it charges, cancel with one tap, and never get surprise-charged again.',
  manifest: '/manifest.webmanifest',
  appleWebApp: { capable: true, title: 'TrialGuard', statusBarStyle: 'default' },
  icons: { icon: '/icon.svg', apple: '/icon.svg' },
};

export const viewport: Viewport = {
  themeColor: '#f7f6f1',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <SessionProvider>
          <ServiceWorkerRegister />
          <OfflineBanner />
          {children}
          <BottomNav />
        </SessionProvider>
      </body>
    </html>
  );
}
