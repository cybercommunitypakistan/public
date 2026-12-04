
import type { Metadata, Viewport } from 'next';

export const metadata: Metadata = {
  title: {
    default: 'Admin — CCP',
    template: '%s · Admin — CCP',
  },
  robots: {
    index: false,
    follow: false,
  },
};

export const viewport: Viewport = {
  themeColor: '#101820',
  width: 'device-width',
  initialScale: 1,
};

export const dynamic = 'force-dynamic';

export default function AdminRootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="admin-root min-h-screen bg-ink-deep text-paper antialiased">
      {children}
    </div>
  );
}
