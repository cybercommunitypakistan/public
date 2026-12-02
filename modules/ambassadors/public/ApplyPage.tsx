// FILE: modules/ambassadors/public/ApplyPage.tsx — public "Become an ambassador" page (open or closed, decided by the admin)
import type { Metadata } from 'next';
import Link from 'next/link';
import SiteHeader from '@/components/layout/SiteHeader';
import { hasDatabase } from '@/lib/db';
import { HONEYPOT_FIELD, TIMING_FIELD, issueFormToken } from '@/lib/security/guard';
import { applicationsOpen, getSettings } from '../service';
import ApplyForm from './ApplyForm';

export const metadata: Metadata = { title: 'Become a CCP Ambassador — Cyber Community Pakistan', description: 'Apply to represent Cyber Community Pakistan on your campus and in your city.' };

export default async function ApplyPage() {
  let state: 'open' | 'closed' | 'down' = 'down', intro = '', closedMessage = '', closes: Date | null = null;
  if (hasDatabase) {
    try { const s = await getSettings(); state = applicationsOpen(s) ? 'open' : 'closed'; intro = s.applicationIntro; closedMessage = s.closedMessage; closes = s.closesAt; } catch { state = 'down'; }
  }
  return (
    <>
      <SiteHeader />
      <main className="min-h-screen bg-ink px-4 pb-24 pt-32 text-paper sm:px-6 sm:pt-40 lg:px-10">
        <div className="mx-auto max-w-3xl">
          <p className="font-mono text-[11px] uppercase tracking-[0.22em] text-emerald">Ambassador programme</p>
          <h1 className="mt-4 font-display text-[clamp(36px,7vw,84px)] font-black uppercase leading-[0.9] tracking-[-0.04em]">Become a CCP Ambassador</h1>
          <p className="mt-5 whitespace-pre-line text-[16.5px] leading-relaxed text-paper/70">{intro || 'Ambassadors represent Cyber Community Pakistan on their campus and in their city: they run sessions, bring people in and help others get started in cybersecurity. It is a volunteer role with real responsibility, recognition and a team behind you.'}</p>
          {state === 'open' ? (<>
            <p className="mt-4 text-[14px] text-paper/55">Takes about 10 minutes. {closes ? `Applications close on ${closes.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Karachi' })}.` : ''} Fields marked <span className="text-emerald">*</span> are required.</p>
            <div className="mt-10 rounded-3xl border border-paper/10 bg-ink-2/60 p-5 sm:p-9"><ApplyForm token={issueFormToken()} trapName={HONEYPOT_FIELD} timingName={TIMING_FIELD} /></div>
          </>) : (
            <div className="mt-10 rounded-3xl border border-paper/10 bg-ink-2/60 p-7 sm:p-9">
              <p className="font-display text-2xl font-black uppercase tracking-tight">{state === 'closed' ? 'Applications are closed' : 'This page is not available right now'}</p>
              <p className="mt-3 text-[15.5px] leading-relaxed text-paper/70">{state === 'closed' ? closedMessage : 'Please try again in a little while.'}</p>
              <div className="mt-6 flex flex-wrap gap-3 text-[14px] font-semibold"><Link href="/" className="rounded-full border border-paper/20 px-5 py-2.5 hover:border-paper/50">Back to the website</Link><Link href="/portal/login" className="rounded-full border border-paper/20 px-5 py-2.5 hover:border-paper/50">Already an ambassador? Sign in</Link></div>
            </div>
          )}
        </div>
      </main>
    </>
  );
}
