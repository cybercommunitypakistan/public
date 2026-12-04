
import type { Metadata, Viewport } from 'next';
import '@fontsource-variable/archivo';
import '@fontsource-variable/inter-tight';
import '@fontsource-variable/jetbrains-mono';
import './globals.css';

import { getSiteData } from '@/lib/content/queries';

export const revalidate = 300;

export async function generateMetadata(): Promise<Metadata> {
  const site = await getSiteData();

  return {
    title: {
      default: `${site.name} — Building Pakistan’s cyber defenders`,
      template: '%s',
    },
    description: `${site.name} (${site.short}) is a community-driven cyber security learning network. Join free programs or become a ${site.short} Ambassador.`,
  };
}

export const viewport: Viewport = {
  themeColor: '#071a2b',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>
        <noscript>
          <style>
            {'[data-fx]{visibility:visible!important}'}
          </style>
        </noscript>

        {children}
      </body>
    </html>
  );
}
