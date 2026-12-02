'use server';
// =============================================================================
// FILE: modules/certificates/public.ts — the public "check a certificate" form
// Honeypot + fill-time token, blocked-IP check and a rate limit. The answer is
// shown on /verify/<id>, which does its own limits and logging.
// =============================================================================
import { redirect } from 'next/navigation';
import { db } from '@/lib/db';
import { rateLimit } from '@/lib/security/rateLimit';
import { blockIp, checkBot, isBlocked, logSecurityEvent } from '@/lib/security/guard';
import { requestInfo } from '@/lib/security/request';
import type { ActionState } from '@/components/admin/ActionForm';
import { CERT_ID_RE, normalizeCertId } from './service';

export async function lookupCertificate(_p: ActionState, fd: FormData): Promise<ActionState> {
  await db.connect();
  const { ip } = await requestInfo();
  if (await isBlocked(ip)) { await logSecurityEvent('blocked_request', 'certificate lookup from blocked IP'); return { ok: false, error: 'Verification is not available from this connection right now.' }; }
  const bot = await checkBot(fd);
  if (bot.bot) { if (bot.reason === 'honeypot') await blockIp(ip, 'verify honeypot', 24); return { ok: false, error: 'Please wait a moment and try again.' }; }
  const rl = await rateLimit(`cert:form:${ip}`, 20, 600);
  if (!rl.ok) return { ok: false, error: `Too many checks. Try again in ${Math.ceil(rl.retryAfter / 60)} minute(s).` };
  const id = normalizeCertId(String(fd.get('certId') ?? ''));
  if (!id) return { ok: false, error: 'Type the certificate ID. It is printed on the certificate.' };
  if (!CERT_ID_RE.test(id)) return { ok: false, error: 'That does not look like a certificate ID. It has four parts, for example CCP-PA-26-K7Q2XM.' };
  redirect(`/verify/${id}`);
}
