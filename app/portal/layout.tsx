// =============================================================================
// FILE: app/portal/layout.tsx — root layout of the ambassador portal
// Its own <html>, like the admin panel: no public header/footer, no smooth
// scroll, no animation, never indexed, never cached.
// =============================================================================
import type { Metadata, Viewport } from 'next';
import '@fontsource-variable/archivo';
import '@fontsource-variable/inter-tight';
import '@fontsource-variable/jetbrains-mono';
import '../globals.css';

export const metadata: Metadata = { title: { default: 'Ambassador portal — CCP', template: '%s · Ambassador portal — CCP' }, robots: { index: false, follow: false } };
export const viewport: Viewport = { themeColor: '#070f1b', width: 'device-width', initialScale: 1 };
export const dynamic = 'force-dynamic';

export default function PortalRootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="app-root">
      <body className="min-h-screen bg-ink-deep text-paper antialiased">{children}</body>
    </html>
  );
}
