// =============================================================================
// FILE: app/admin/layout.tsx — root layout for the admin panel
// Its own <html>: no smooth scroll, no public header/footer, no animation,
// never indexed. (There is deliberately NO app/layout.tsx — each area of the
// site has its own root layout: (site), admin, portal.)
// =============================================================================
import type { Metadata, Viewport } from 'next';
import '@fontsource-variable/archivo';
import '@fontsource-variable/inter-tight';
import '@fontsource-variable/jetbrains-mono';
import '../globals.css';

export const metadata: Metadata = { title: { default: 'Admin — CCP', template: '%s · Admin — CCP' }, robots: { index: false, follow: false } };
export const viewport: Viewport = { themeColor: '#070f1b', width: 'device-width', initialScale: 1 };
export const dynamic = 'force-dynamic';

export default function AdminRootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="app-root">
      <body className="min-h-screen bg-ink-deep text-paper antialiased">{children}</body>
    </html>
  );
}
