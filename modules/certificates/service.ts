// =============================================================================
// FILE: modules/certificates/service.ts — issuing, storing, emailing, re-creating
// Callers authorise first. Nothing here trusts a certificate ID from a browser
// without CERT_ID_RE.
// =============================================================================
import 'server-only';
import { randomInt } from 'node:crypto';
import { db } from '@/lib/db';
import { deleteFile, getFile, putFile, StorageError } from '@/lib/files/store';
import { mailConfigured, sendMail } from '@/lib/mail';
import { Certificate, CertTemplate, type ICertificate, type ICertTemplate } from './models';
import { renderCertificate } from './render';
import { FONTS, LONG_NAME, PLACEHOLDERS, isFont, kindCode, kindLabel, longDate, type Design, type Field } from './types';

export const siteUrl = () => (process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000').replace(/\/$/, '');
export const verifyUrl = (certId: string) => `${siteUrl()}/verify/${certId}`;
export const CERT_ID_RE = /^[A-Z0-9]{2,8}-[A-Z]{2}-\d{2}-[A-Z0-9]{6}$/;
export const normalizeCertId = (v: string) => v.trim().toUpperCase().replace(/\s+/g, '').replace(/[–—]/g, '-').slice(0, 40);
export const bgKey = (id: string, ext: string) => `cert/tpl/${id}/bg.${ext}`;
export const fieldImageKey = (id: string, field: string) => `cert/tpl/${id}/f-${field}`;

const num = (v: unknown, min: number, max: number, d: number) => { const n = Number(v); return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : d; };
/** Whatever the browser sends is rebuilt field by field: only known keys, clamped numbers, known fonts, hex colours. */
export function cleanDesign(raw: unknown): Design {
  const list = Array.isArray((raw as Design)?.fields) ? (raw as Design).fields.slice(0, 40) : [];
  const fields: Field[] = [];
  for (const f of list) {
    if (!f || typeof f !== 'object') continue;
    const id = String(f.id ?? '').replace(/[^a-z0-9]/gi, '').slice(0, 12);
    if (!id || fields.some((x) => x.id === id)) continue;
    const w = num(f.w, 0.02, 1, 0.4), h = num(f.h, 0.02, 1, 0.08);
    fields.push({
      id, type: f.type === 'qr' || f.type === 'image' ? f.type : 'text', w, h, x: num(f.x, 0, 1 - w, 0.3), y: num(f.y, 0, 1 - h, 0.4),
      text: String(f.text ?? '').replace(/[\u0000-\u001f]/g, ' ').slice(0, 400), font: isFont(String(f.font)) ? String(f.font) : FONTS[9][0], size: num(f.size, 0.008, 0.3, 0.04),
      color: /^#[0-9a-f]{6}$/i.test(String(f.color)) ? String(f.color).toLowerCase() : '#0b1b2b', align: f.align === 'left' || f.align === 'right' ? f.align : 'center',
      upper: Boolean(f.upper), wrap: Boolean(f.wrap), hasImage: Boolean(f.hasImage),
    });
  }
  return { fields };
}

export type IssueInput = {
  name: string; email?: string; event?: string; date?: string; title?: string; designation?: string; ambassadorId?: string;
  memberRef?: string; extra?: Record<string, string>;
};
export type IssueResult = { ok: true; certId: string; warnings: string[] } | { ok: false; error: string };

export function valuesFor(tpl: Pick<ICertTemplate, 'kind' | 'title'>, d: IssueInput, certId: string, issuedAt: Date): Record<string, string> {
  return {
    name: d.name.trim(), cert_id: certId, event: (d.event ?? '').trim(), date: (d.date ?? '').trim(), issue_date: longDate(issuedAt),
    title: (d.title || tpl.title || kindLabel(tpl.kind)).trim(), designation: (d.designation ?? '').trim(), ambassador_id: (d.ambassadorId ?? '').trim(), verify_url: verifyUrl(certId),
  };
}

async function templateAssets(tpl: ICertTemplate) {
  const background = tpl.bgKey ? await getFile(tpl.bgKey) : null;
  if (tpl.bgKey && !background) throw new StorageError('The template picture is missing from storage. Upload it again on the template page.');
  const images: Record<string, { data: Buffer; type: string }> = {};
  for (const f of tpl.design.fields) if (f.type === 'image' && f.hasImage) { const img = await getFile(fieldImageKey(String(tpl._id), f.id)); if (img) images[f.id] = img; }
  return { background, images };
}
const render = async (tpl: ICertTemplate, values: Record<string, string>) => {
  const a = await templateAssets(tpl);
  return renderCertificate({ ...a, w: tpl.w, h: tpl.h, design: tpl.design, values, title: `${values.title} — ${values.name}`, qrUrl: values.verify_url });
};

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';   // no 0/O, 1/I: easy to read out and type
const newId = (tpl: Pick<ICertTemplate, 'idPrefix' | 'kind'>) => `${(tpl.idPrefix || 'CCP').toUpperCase()}-${kindCode(tpl.kind)}-${String(new Date().getFullYear()).slice(2)}-${Array.from({ length: 6 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('')}`;

export function previewPdf(tpl: ICertTemplate, long = false) {
  const values: Record<string, string> = Object.fromEntries(PLACEHOLDERS.map((p) => [p[0], p[2]]));
  values.title = tpl.title || kindLabel(tpl.kind); values.cert_id = `${tpl.idPrefix || 'CCP'}-${kindCode(tpl.kind)}-00-SAMPLE`; values.verify_url = `${siteUrl()}/verify`;
  if (long) values.name = LONG_NAME;
  return render(tpl, values);
}

/**
 * Issues one certificate. The database record is the certificate: if the PDF cannot be
 * stored or the email fails, the certificate still exists, verifies, and says what went wrong.
 */
export async function issueCertificate(tpl: ICertTemplate, d: IssueInput, o: { sendEmail?: boolean; batch?: string; actor: string; allowDuplicate?: boolean }): Promise<IssueResult> {
  await db.connect();
  const name = d.name.replace(/\s+/g, ' ').trim(), email = (d.email ?? '').trim().toLowerCase();
  if (name.length < 2 || name.length > 120) return { ok: false, error: 'The name is missing or longer than 120 characters.' };
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return { ok: false, error: `“${email}” is not a valid email address.` };
  if (!tpl.active) return { ok: false, error: 'This template is switched off.' };
  if (!tpl.w || !tpl.design.fields.length) return { ok: false, error: 'This template has no picture or no fields yet.' };
  if (!o.allowDuplicate) {
    const dup = await Certificate.findOne({ template: tpl._id, status: 'issued', 'values.event': (d.event ?? '').trim(), ...(email ? { recipientEmail: email } : { recipientName: name }) }).select('certId').lean();
    if (dup) return { ok: false, error: `Already issued to this person for the same event (${dup.certId}).` };
  }
  const issuedAt = new Date(), warnings: string[] = [];
  let cert: ICertificate | null = null, values: Record<string, string> = {};
  for (let i = 0; i < 5 && !cert; i++) {
    const certId = newId(tpl);
    values = valuesFor(tpl, { ...d, name }, certId, issuedAt);
    try {
      cert = (await Certificate.create({
        certId, template: tpl._id, templateName: tpl.name, kind: tpl.kind, title: values.title, recipientName: name, recipientEmail: email, memberRef: d.memberRef ?? '', values, issuedAt, signatory: tpl.signatory,
        expiresAt: tpl.validMonths ? new Date(new Date(issuedAt).setMonth(issuedAt.getMonth() + tpl.validMonths)) : null, batch: o.batch ?? '', issuedBy: o.actor,
      })).toObject() as ICertificate;
    } catch (e) { if ((e as { code?: number }).code !== 11000) return { ok: false, error: 'The certificate could not be saved. Try again.' }; }
  }
  if (!cert) return { ok: false, error: 'Could not reserve a certificate ID. Try again.' };

  let pdf: Uint8Array | null = null;
  try { pdf = await render(tpl, values); }
  catch (e) {
    await Certificate.deleteOne({ _id: cert._id });   // nothing was sent to anyone yet: no half-made certificate is left behind
    return { ok: false, error: e instanceof StorageError ? e.message : 'The PDF could not be created from this template.' };
  }
  const key = `cert/pdf/${cert.certId}.pdf`;
  try { await putFile(key, pdf, 'application/pdf'); await Certificate.updateOne({ _id: cert._id }, { $set: { fileKey: key } }); }
  catch (e) { warnings.push(`PDF not stored (${e instanceof StorageError ? e.message : 'storage error'}). It is re-created whenever someone opens it.`); }

  if (o.sendEmail && email) { const r = await emailCertificate({ ...cert, values }, pdf); if (!r.ok) warnings.push(r.error); }
  else if (o.sendEmail && !email) warnings.push('No email address, so nothing was sent.');
  return { ok: true, certId: cert.certId, warnings };
}

export async function emailCertificate(cert: Pick<ICertificate, '_id' | 'certId' | 'recipientName' | 'recipientEmail' | 'title' | 'values'>, pdf?: Uint8Array | null): Promise<{ ok: true } | { ok: false; error: string }> {
  const fail = async (error: string) => { await Certificate.updateOne({ _id: cert._id }, { $set: { emailError: error.slice(0, 300) } }); return { ok: false as const, error }; };
  if (!cert.recipientEmail) return fail('No email address on this certificate.');
  if (!mailConfigured()) return fail('Email is not set up (RESEND_API_KEY / MAIL_FROM).');
  if (!pdf) { const r = await certificatePdf(cert.certId); pdf = r.ok ? r.pdf : null; }
  const sent = await sendMail(cert.recipientEmail, `Your ${cert.title} — Cyber Community Pakistan`, [
    `Dear ${cert.recipientName},`,
    `${pdf ? 'Your certificate is attached' : 'Your certificate is ready'}${cert.values?.event ? ` for ${cert.values.event}` : ''}.`,
    `Certificate ID: ${cert.certId}`,
    `Anyone can confirm that it is genuine, and you can download it again, at: ${verifyUrl(cert.certId)}`,
    'Congratulations from everyone at Cyber Community Pakistan.',
  ], pdf ? [{ filename: `${cert.certId}.pdf`, content: Buffer.from(pdf) }] : []);
  if (!sent) return fail('The email service did not accept the message.');
  await Certificate.updateOne({ _id: cert._id }, { $set: { emailedAt: new Date(), emailError: '' } });
  return { ok: true };
}

/** The PDF of a certificate: from storage, or made again from the template when the stored file is gone. */
export async function certificatePdf(certId: string): Promise<{ ok: true; pdf: Uint8Array; recreated: boolean } | { ok: false; reason: 'not_found' | 'revoked' | 'template_missing' | 'failed' }> {
  await db.connect();
  const cert = await Certificate.findOne({ certId }).lean<ICertificate>();
  if (!cert) return { ok: false, reason: 'not_found' };
  if (cert.status === 'revoked') return { ok: false, reason: 'revoked' };
  if (cert.fileKey) { try { const f = await getFile(cert.fileKey); if (f) return { ok: true, pdf: f.data, recreated: false }; } catch { /* storage down: try to re-create below */ } }
  const tpl = cert.template ? await CertTemplate.findById(cert.template).lean<ICertTemplate>() : null;
  if (!tpl) return { ok: false, reason: 'template_missing' };
  try {
    const pdf = await render(tpl, { ...cert.values, verify_url: verifyUrl(cert.certId) });
    const key = `cert/pdf/${cert.certId}.pdf`;
    try { await putFile(key, pdf, 'application/pdf'); await Certificate.updateOne({ _id: cert._id }, { $set: { fileKey: key } }); } catch { /* still serve it */ }
    return { ok: true, pdf, recreated: true };
  } catch (e) { console.error('[cert] re-create', certId, e instanceof Error ? e.message : e); return { ok: false, reason: 'failed' }; }
}

export async function removeTemplateFiles(tpl: ICertTemplate) {
  if (tpl.bgKey) await deleteFile(tpl.bgKey);
  for (const f of tpl.design.fields) if (f.type === 'image') await deleteFile(fieldImageKey(String(tpl._id), f.id));
}
