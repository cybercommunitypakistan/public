'use server';
// =============================================================================
// FILE: modules/ambassadors/actions/public.ts — the public application form
// Defences: honeypot + minimum fill time, blocked-IP check, per-IP and global
// rate limits, strict validation, one application per email (answered with the
// same message either way, so the form can't be used to test who has applied).
// =============================================================================
import { z } from 'zod';
import { db } from '@/lib/db';
import { sendMail } from '@/lib/mail';
import { rateLimit } from '@/lib/security/rateLimit';
import { blockIp, checkBot, isBlocked, logSecurityEvent } from '@/lib/security/guard';
import { requestInfo } from '@/lib/security/request';
import { hashIp } from '@/lib/security/crypto';
import { str } from '@/lib/admin/result';
import type { ActionState } from '@/components/admin/ActionForm';
import { CYBER_LEVELS, DOMAINS, EDU_STATUSES } from '../config';
import { Application, Member } from '../models';
import { applicationsOpen, getSettings } from '../service';

const long = (min: number, msg: string) => z.string().trim().min(min, msg).max(3000);
const schema = z.object({
  name: z.string().trim().min(3, 'Enter your full name').max(80).regex(/^[^<>{}\[\]\\]+$/, 'Letters only, please'),
  email: z.string().trim().toLowerCase().email('Enter a valid email address').max(254),
  phone: z.string().trim().regex(/^\+[0-9 ()-]{8,20}$/, 'Include the country code, e.g. +92 300 1234567'),
  country: z.string().trim().min(2, 'Enter your country').max(60), city: z.string().trim().min(2, 'Enter your city').max(80),
  educationStatus: z.string().refine((v) => EDU_STATUSES.includes(v), 'Choose one'), institution: z.string().trim().min(2, 'Enter your institution or organisation').max(160),
  fieldOfStudy: z.string().trim().min(2, 'Enter your field').max(120),
  linkedin: z.string().trim().max(200).refine((v) => !v || /^https:\/\/([a-z]+\.)?linkedin\.com\/[^\s<>"']+$/i.test(v), 'Paste the full link, starting with https://linkedin.com/'),
  level: z.string().refine((v) => CYBER_LEVELS.includes(v), 'Choose one'), domain: z.string().refine((v) => DOMAINS.includes(v), 'Choose one'),
  contribution: long(20, 'Tell us a little more (at least a sentence or two)'), motivation: long(40, 'Tell us a little more (at least a few sentences)'), plan30: long(40, 'Tell us a little more (at least a few sentences)'),
  otherCommunities: z.string().trim().max(300), initiative: long(40, 'Tell us a little more (at least a few sentences)'), anythingElse: z.string().trim().max(2000),
});
const DONE = 'Thank you — your application has been received. We read every application and will email you once a decision is made.';

export async function apply(_p: ActionState, fd: FormData): Promise<ActionState> {
  await db.connect();
  const { ip } = await requestInfo();
  if (await isBlocked(ip)) { await logSecurityEvent('blocked_request', 'ambassador application from blocked IP'); return { ok: false, error: 'This form is not available right now.' }; }
  const bot = await checkBot(fd);
  if (bot.bot) {
    if (bot.reason === 'honeypot') await blockIp(ip, 'application honeypot', 24);
    await logSecurityEvent(bot.reason, 'ambassador application');
    return { ok: true, message: DONE };           // bots are told it worked
  }
  const rl = await rateLimit(`amb:apply:${ip}`, 5, 3600);
  if (!rl.ok) { if (rl.count === 6) await logSecurityEvent('rate_limit', 'ambassador applications per IP'); return { ok: false, error: 'Too many applications from this connection. Try again in an hour.' }; }
  const all = await rateLimit('amb:apply:all', 600, 3600);
  if (!all.ok) return { ok: false, error: 'We are receiving a lot of applications right now. Please try again in a little while.' };

  const settings = await getSettings();
  if (!applicationsOpen(settings)) return { ok: false, error: settings.closedMessage };
  const parsed = schema.safeParse(Object.fromEntries(Object.keys(schema.shape).map((k) => [k, str(fd, k, 3000)])));
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const i of parsed.error.issues) { const k = String(i.path[0] ?? ''); if (k && !fieldErrors[k]) fieldErrors[k] = i.message; }
    return { ok: false, error: `Please check ${Object.keys(fieldErrors).length} field(s) marked below.`, fieldErrors };
  }
  if (fd.get('confirm') !== 'on') return { ok: false, error: 'Please confirm the statement at the end of the form.', fieldErrors: { confirm: 'Required' } };
  const d = parsed.data;
  if (!(await Application.exists({ email: d.email })) && !(await Member.exists({ email: d.email }))) {
    await Application.create({ ...d, secureHer: fd.get('secureHer') === 'yes', confirmed: true, source: 'public', ipHash: hashIp(ip) });
    await sendMail(d.email, 'We received your CCP Ambassador application', [`Hi ${d.name},`, 'Thank you for applying to the CCP Ambassador Programme. Your application is with our team.', 'We will email you at this address once a decision is made. There is no need to apply again.']);
  }
  return { ok: true, message: DONE };
}
