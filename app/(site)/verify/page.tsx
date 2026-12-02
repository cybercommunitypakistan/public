// FILE: app/(site)/verify/page.tsx — public: check whether a certificate is genuine
import type { Metadata } from 'next';
import SiteHeader from '@/components/layout/SiteHeader';
import { HONEYPOT_FIELD, TIMING_FIELD, issueFormToken } from '@/lib/security/guard';
import VerifyForm from '@/modules/certificates/components/VerifyForm';

export const dynamic = 'force-dynamic'; // a fresh signed form token on every load
export const metadata: Metadata = { title: 'Verify a certificate — Cyber Community Pakistan', description: 'Check that a certificate or award from Cyber Community Pakistan is genuine.' };

export default function VerifyPage() {
  return (
    <>
      <SiteHeader />
      <main className="min-h-screen bg-ink px-4 pb-24 pt-32 text-paper sm:px-6 sm:pt-40 lg:px-10">
        <div className="mx-auto max-w-2xl">
          <p className="font-mono text-[11px] uppercase tracking-[0.22em] text-emerald">Certificates</p>
          <h1 className="mt-4 font-display text-[clamp(34px,7vw,72px)] font-black uppercase leading-[0.92] tracking-[-0.04em]">Verify a certificate</h1>
          <p className="mt-5 text-[16.5px] leading-relaxed text-paper/70">Every certificate and award issued by Cyber Community Pakistan has its own ID. Enter it here to confirm that the certificate is genuine and still valid.</p>
          <div className="mt-9 rounded-3xl border border-paper/10 bg-ink-2/60 p-5 sm:p-8"><VerifyForm token={issueFormToken()} trapName={HONEYPOT_FIELD} timingName={TIMING_FIELD} /></div>
          <p className="mt-6 text-[13.5px] leading-relaxed text-paper/50">Employers and institutions: a certificate is genuine only if this page confirms it. A PDF or a picture alone is not proof.</p>
        </div>
      </main>
    </>
  );
}
