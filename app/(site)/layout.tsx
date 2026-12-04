
import type { Metadata, Viewport } from 'next';

import SmoothScroll from '@/components/providers/SmoothScroll';
import SiteProvider from '@/components/providers/SiteProvider';
import ScrollIndicator from '@/components/layout/ScrollIndicator';
import SiteFooter from '@/components/footer/SiteFooter';

import { getSiteData } from '@/lib/content/queries';
import { getTheme } from '@/lib/cms/queries';
import { themeCss } from '@/lib/cms/theme';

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

export async function generateViewport(): Promise<Viewport> {
  const theme = await getTheme();

  return {
    themeColor: theme.ink,
  };
}

export default async function SiteLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const [site, theme] = await Promise.all([
    getSiteData(),
    getTheme(),
  ]);

  return (
    <SiteProvider value={site}>
      <style
        id="ccp-theme"
        dangerouslySetInnerHTML={{
          __html: themeCss(theme),
        }}
      />

      <SmoothScroll>
        <div className="relative z-10 overflow-hidden rounded-b-[28px] bg-ink shadow-[0_40px_80px_-20px_rgba(0,0,0,.7)] sm:rounded-b-[44px]">
          {children}
        </div>

        <SiteFooter />
        <ScrollIndicator />
      </SmoothScroll>
    </SiteProvider>
  );
}
