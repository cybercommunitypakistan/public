
import type { Metadata, Viewport } from 'next';

export const metadata: Metadata = {
  title: {
    default: 'Ambassador Portal — CCP',
    template: '%s · CCP Portal',
  },
  robots: {
    index: false,
    follow: false,
  },
};

export const viewport: Viewport = {
  themeColor: '#070f1b',
  width: 'device-width',
  initialScale: 1,
};

export const dynamic = 'force-dynamic';

export default function PortalRootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="portal-root min-h-screen bg-ink-deep text-paper antialiased">
      {children}
    </div>
  );
}
