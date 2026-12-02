// =============================================================================
// FILE: app/(site)/verify/[id]/page.tsx — public result for one certificate ID
// Shows only what is printed on the certificate (never the email address).
// Every outcome has its own clear message: valid, expired, revoked, not found,
// not an ID, too many checks, or the service being down. Repeated guessing of
// IDs from one connection gets that connection blocked.
// =============================================================================
import type { Metadata } from 'next';
import Link from 'next/link';
import SiteHeader from '@/components/layout/SiteHeader';
import { db, hasDatabase } from '@/lib/db';
import { rateLimit } from '@/lib/security/rateLimit';
import { blockIp, isBlocked, logSecurityEvent } from '@/lib/security/guard';
import { requestInfo } from '@/lib/security/request';
import { hashIp } from '@/lib/security/crypto';
import { getFile } from '@/lib/files/store';
import { Certificate, CertLookup, CertTemplate, type ICertificate } from '@/modules/certificates/models';
import { CERT_ID_RE, normalizeCertId } from '@/modules/certificates/service';
import { kindLabel, longDate } from '@/modules/certificates/types';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Certificate verification — Cyber Community Pakistan', robots: { index: false, follow: false } };

type State = 'valid' | 'expired' | 'revoked' | 'not_found' | 'bad_id' | 'busy' | 'blocked' | 'down';

async function check(raw: string): Promise<{ state: State; id: string; cert?: ICertificate; file?: 'ok' | 'recreate' | 'none' }> {
  const id = normalizeCertId(decodeURIComponent(raw));
  if (!CERT_ID_RE.test(id)) return { state: 'bad_id', id: id.replace(/[^A-Z0-9-]/g, '').slice(0, 30) };
  if (!hasDatabase) return { state: 'down', id };
  try {
    await db.connect();
    const { ip } = await requestInfo();
    if (await isBlocked(ip)) return { state: 'blocked', id };
    const rl = await rateLimit(`cert:verify:${ip}`, 30, 600);
    if (!rl.ok) { if (rl.count === 31) await logSecurityEvent('rate_limit', 'certificate verification'); return { state: 'busy', id }; }
    const cert = await Certificate.findOne({ certId: id }).lean<ICertificate>();
    const ipHash = hashIp(ip);
    await CertLookup.create({ certId: id, found: Boolean(cert), ipHash }).catch(() => undefined);
    if (!cert) {
      // somebody trying one ID after another: stop them
      const misses = await CertLookup.countDocuments({ ipHash, found: false, createdAt: { $gt: new Date(Date.now() - 3600_000) } });
      if (misses >= 12) { await blockIp(ip, 'guessing certificate IDs', 12); await logSecurityEvent('rate_limit', `certificate ID guessing (${misses} misses in an hour)`); }
      return { state: 'not_found', id };
    }
    await Certificate.updateOne({ _id: cert._id }, { $inc: { lookups: 1 } }).catch(() => undefined);
    if (cert.status === 'revoked') return { state: 'revoked', id, cert };
    // is there a PDF to offer? stored file → yes; otherwise only if the template still exists to make it again
    let file: 'ok' | 'recreate' | 'none' = 'none';
    try { if (cert.fileKey && (await getFile(cert.fileKey))) file = 'ok'; } catch { /* storage down */ }
    if (file === 'none' && cert.template && (await CertTemplate.exists({ _id: cert.template, w: { $gt: 0 } }))) file = 'recreate';
    return { state: cert.expiresAt && cert.expiresAt < new Date() ? 'expired' : 'valid', id, cert, file };
  } catch (e) { console.error('[verify]', e instanceof Error ? e.message : e); return { state: 'down', id }; }
}

const TONE: Record<State, [string, string, string]> = {
  valid: ['border-emerald/50 bg-emerald/10', 'text-emerald', 'm5 12 5 5 9-10'], expired: ['border-amber-400/50 bg-amber-400/10', 'text-amber-300', 'M12 7v6l3 2'], revoked: ['border-rose/50 bg-rose/10', 'text-rose', 'M6 6l12 12M18 6 6 18'],
  not_found: ['border-rose/50 bg-rose/10', 'text-rose', 'M6 6l12 12M18 6 6 18'], bad_id: ['border-paper/20 bg-paper/[0.04]', 'text-paper/70', 'M12 8v5m0 3h.01'], busy: ['border-amber-400/50 bg-amber-400/10', 'text-amber-300', 'M12 7v6l3 2'],
  blocked: ['border-paper/20 bg-paper/[0.04]', 'text-paper/70', 'M12 8v5m0 3h.01'], down: ['border-paper/20 bg-paper/[0.04]', 'text-paper/70', 'M12 8v5m0 3h.01'],
};
const HEAD: Record<State, [string, string]> = {
  valid: ['Genuine certificate', 'This certificate was issued by Cyber Community Pakistan and is valid.'],
  expired: ['Genuine, but expired', 'This certificate was issued by Cyber Community Pakistan. Its validity period has ended.'],
  revoked: ['This certificate was revoked', 'It was issued by Cyber Community Pakistan but is no longer valid.'],
  not_found: ['No certificate with this ID', 'We have no record of this ID. Check it against the certificate: the letters O and I are never used, only the digits 2–9. If it still fails, the certificate may not be genuine.'],
  bad_id: ['That is not a certificate ID', 'A certificate ID has four parts separated by dashes, for example CCP-PA-26-K7Q2XM.'],
  busy: ['Too many checks from your connection', 'Please wait about ten minutes and try again.'],
  blocked: ['Verification is not available from your connection', 'If you need a certificate confirmed, contact Cyber Community Pakistan directly.'],
  down: ['We can’t check certificates right now', 'This is a problem on our side, not with the certificate. Please try again in a little while.'],
};

export default async function VerifyResult({ params }: { params: Promise<{ id: string }> }) {
  const r = await check((await params).id);
  const c = r.cert, [box, ink, icon] = TONE[r.state], [title, text] = HEAD[r.state];
  const rows: [string, string | undefined][] = c ? [['Awarded to', c.recipientName], ['Certificate', c.title || kindLabel(c.kind)], ['For', c.values?.event], ['Event date', c.values?.date], ['Role', c.values?.designation], ['Ambassador ID', c.values?.ambassador_id],
    ['Issued on', longDate(c.issuedAt)], ['Valid until', c.expiresAt ? longDate(c.expiresAt) : 'No expiry'], ['Authorised by', c.signatory], ['Certificate ID', c.certId]] : [];
  return (
    <>
      <SiteHeader />
      <main className="min-h-screen bg-ink px-4 pb-24 pt-32 text-paper sm:px-6 sm:pt-40 lg:px-10">
        <div className="mx-auto max-w-2xl">
          <p className="font-mono text-[11px] uppercase tracking-[0.22em] text-emerald">Certificate verification</p>
          <div className={`mt-5 rounded-3xl border p-6 sm:p-8 ${box}`} role={r.state === 'valid' ? 'status' : 'alert'}>
            <div className="flex items-start gap-4">
              <span className={`grid size-12 shrink-0 place-items-center rounded-full border border-current ${ink}`}><svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d={icon} /></svg></span>
              <div className="min-w-0">
                <h1 className="font-display text-[clamp(24px,5vw,36px)] font-black uppercase leading-[1] tracking-[-0.02em]">{title}</h1>
                <p className="mt-2.5 text-[15.5px] leading-relaxed text-paper/80">{text}</p>
                {r.state === 'revoked' && c?.revokedReason && <p className="mt-2 text-[15px] text-paper/80"><b>Reason:</b> {c.revokedReason}{c.revokedAt ? ` (${longDate(c.revokedAt)})` : ''}</p>}
                {(r.state === 'not_found' || r.state === 'bad_id') && r.id && <p className="mt-3 break-all font-mono text-[14px] text-paper/60">You entered: {r.id}</p>}
              </div>
            </div>
          </div>

          {c && (
            <div className="mt-5 rounded-3xl border border-paper/10 bg-ink-2/60 p-6 sm:p-8">
              <dl className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
                {rows.filter(([, v]) => v).map(([k, v]) => <div key={k} className="min-w-0"><dt className="text-[12px] uppercase tracking-[0.1em] text-paper/45">{k}</dt><dd className={`mt-1 break-words text-[16px] ${k === 'Awarded to' ? 'font-display text-[20px] font-black' : ''} ${k === 'Certificate ID' ? 'font-mono' : ''}`}>{v}</dd></div>)}
              </dl>
              {r.state !== 'revoked' && (
                <div className="mt-7 border-t border-paper/10 pt-6">
                  {r.file === 'none' ? (
                    <p className="rounded-xl border border-amber-400/30 bg-amber-400/10 px-4 py-3 text-[14px] leading-relaxed text-amber-100">The record above is genuine, but the certificate file itself is not available to download right now. The details on this page are the official record. The holder can ask Cyber Community Pakistan for a new copy.</p>
                  ) : (
                    <div className="flex flex-wrap gap-3">
                      <a href={`/api/cert/file/${c.certId}`} target="_blank" rel="noopener" className="rounded-full bg-emerald px-6 py-3 font-display text-[13px] font-black uppercase tracking-wide text-ink hover:bg-emerald-soft">View certificate</a>
                      <a href={`/api/cert/file/${c.certId}?dl=1`} className="rounded-full border border-paper/25 px-6 py-3 font-display text-[13px] font-black uppercase tracking-wide hover:border-paper/60">Download PDF</a>
                    </div>
                  )}
                  <p className="mt-4 text-[13px] text-paper/50">Compare the name and details above with the certificate you were shown. If they differ, trust this page.</p>
                </div>
              )}
            </div>
          )}
          <div className="mt-7 flex flex-wrap gap-x-6 gap-y-2 text-[14px] font-semibold"><Link href="/verify" className="text-emerald hover:underline">← Check another certificate</Link><Link href="/" className="text-paper/55 hover:text-paper">Cyber Community Pakistan</Link></div>
        </div>
      </main>
    </>
  );
}
