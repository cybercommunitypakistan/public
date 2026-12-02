'use server';
// =============================================================================
// FILE: modules/certificates/actions.ts — templates, issuing (one + bulk), revoke, email
// Every action checks the permission itself; ids from the browser are validated.
// =============================================================================
import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import { db } from '@/lib/db';
import { authorize } from '@/lib/auth/guard';
import { audit } from '@/lib/audit';
import { rateLimit } from '@/lib/security/rateLimit';
import { bool, fail, isId, ok, str, zodFail } from '@/lib/admin/result';
import type { ActionState } from '@/components/admin/ActionForm';
import { Certificate, CertTemplate, type ICertTemplate } from './models';
import { cleanDesign, emailCertificate, issueCertificate, removeTemplateFiles } from './service';
import { CERT_KINDS, kindLabel } from './types';

const tplSchema = z.object({
  name: z.string().trim().min(2, 'Give the template a name').max(120), kind: z.string().refine((k) => CERT_KINDS.some((c) => c[0] === k), 'Choose a type'), title: z.string().trim().max(120),
  idPrefix: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{2,8}$/, '2–8 letters or digits'), signatory: z.string().trim().max(160), validMonths: z.coerce.number().int().min(0).max(240),
});

export async function saveTemplate(_p: ActionState, fd: FormData): Promise<ActionState> {
  const auth = await authorize('certificates.manage'); if (!auth.ok) return fail(auth.error);
  const id = str(fd, 'id', 24);
  const parsed = tplSchema.safeParse({ name: str(fd, 'name'), kind: str(fd, 'kind'), title: str(fd, 'title'), idPrefix: str(fd, 'idPrefix') || 'CCP', signatory: str(fd, 'signatory'), validMonths: str(fd, 'validMonths') || '0' });
  if (!parsed.success) return zodFail(parsed.error);
  await db.connect();
  if (isId(id)) {
    const r = await CertTemplate.updateOne({ _id: id }, { $set: { ...parsed.data, active: bool(fd, 'active') } });
    if (!r.matchedCount) return fail('Template not found.');
    await audit(auth.user, 'cert.template.update', `template:${parsed.data.name}`);
    return ok('Settings saved.');
  }
  const t = await CertTemplate.create({ ...parsed.data, title: parsed.data.title || kindLabel(parsed.data.kind), createdBy: auth.user.email });
  await audit(auth.user, 'cert.template.create', `template:${parsed.data.name}`);
  return ok('Template created. Now upload the certificate picture.', `/admin/certificates/templates/${t._id}`);
}

/** Called by the designer (autosave). */
export async function saveDesign(id: string, design: unknown): Promise<ActionState> {
  const auth = await authorize('certificates.manage'); if (!auth.ok) return fail(auth.error);
  if (!isId(id)) return fail('Invalid template.');
  if (JSON.stringify(design ?? null).length > 60_000) return fail('The design is too large.');
  await db.connect();
  const r = await CertTemplate.updateOne({ _id: id }, { $set: { design: cleanDesign(design) } });
  return r.matchedCount ? ok('Saved') : fail('Template not found.');
}

export async function duplicateTemplate(id: string): Promise<ActionState> {
  const auth = await authorize('certificates.manage'); if (!auth.ok) return fail(auth.error);
  if (!isId(id)) return fail('Invalid template.');
  await db.connect();
  const t = await CertTemplate.findById(id).lean<ICertTemplate>();
  if (!t) return fail('Template not found.');
  // the copy shares the picture file; field images are not copied (upload them again on the copy)
  await CertTemplate.create({ name: `${t.name} (copy)`.slice(0, 120), kind: t.kind, title: t.title, idPrefix: t.idPrefix, signatory: t.signatory, validMonths: t.validMonths, active: false, bgKey: t.bgKey, bgType: t.bgType, bgV: t.bgV, w: t.w, h: t.h,
    design: { fields: t.design.fields.map((f) => ({ ...f, hasImage: false })) }, createdBy: auth.user.email });
  await audit(auth.user, 'cert.template.duplicate', `template:${t.name}`);
  return ok('Copied.');
}
export async function deleteTemplate(id: string): Promise<ActionState> {
  const auth = await authorize('certificates.manage'); if (!auth.ok) return fail(auth.error);
  if (!isId(id)) return fail('Invalid template.');
  await db.connect();
  const used = await Certificate.countDocuments({ template: id });
  if (used) return fail(`${used} certificate(s) were issued from this template. It is needed to re-create their PDFs, so it can’t be deleted. Switch it off instead (untick “Active”).`);
  const t = await CertTemplate.findByIdAndDelete(id).lean<ICertTemplate>();
  if (t && !(await CertTemplate.exists({ bgKey: t.bgKey }))) await removeTemplateFiles(t);
  await audit(auth.user, 'cert.template.delete', `template:${t?.name ?? id}`);
  return ok('Deleted.');
}

const rowSchema = z.object({ name: z.string().max(200), email: z.string().max(254).optional(), event: z.string().max(160).optional(), date: z.string().max(60).optional(), title: z.string().max(120).optional(), designation: z.string().max(120).optional(), ambassadorId: z.string().max(40).optional() });
async function loadTemplate(id: string) { return isId(id) ? CertTemplate.findById(id).lean<ICertTemplate>() : null; }

export async function issueOne(_p: ActionState, fd: FormData): Promise<ActionState> {
  const auth = await authorize('certificates.issue'); if (!auth.ok) return fail(auth.error);
  await db.connect();
  const tpl = await loadTemplate(str(fd, 'template', 24));
  if (!tpl) return fail('Choose a template.', { template: 'Required' });
  const r = await issueCertificate(tpl, { name: str(fd, 'name', 200), email: str(fd, 'email', 254), event: str(fd, 'event', 160), date: str(fd, 'date', 60), title: str(fd, 'title', 120), designation: str(fd, 'designation', 120), ambassadorId: str(fd, 'ambassadorId', 40) },
    { sendEmail: bool(fd, 'sendEmail'), actor: auth.user.email, allowDuplicate: bool(fd, 'allowDuplicate') });
  if (!r.ok) return fail(r.error);
  await audit(auth.user, 'cert.issue', `cert:${r.certId}`);
  return ok(`Issued: ${r.certId}${r.warnings.length ? `\n${r.warnings.join('\n')}` : ''}`, r.warnings.length ? undefined : `/admin/certificates/${r.certId}`);
}

export type BatchRowResult = { ok: boolean; certId?: string; error?: string; warnings?: string[] };
/** Bulk issue, called by the browser in small chunks so a big sheet never hits a time limit and progress is visible. */
export async function issueBatch(templateId: string, batch: string, rows: unknown[], opts: { sendEmail: boolean; allowDuplicate: boolean }): Promise<{ ok: true; results: BatchRowResult[] } | { ok: false; error: string }> {
  const auth = await authorize('certificates.issue'); if (!auth.ok) return { ok: false, error: auth.error };
  if (!Array.isArray(rows) || rows.length < 1 || rows.length > 8) return { ok: false, error: 'Invalid batch.' };
  if (!/^[a-z0-9]{6,24}$/.test(batch)) return { ok: false, error: 'Invalid batch.' };
  const rl = await rateLimit(`cert:batch:${auth.user.id}`, 400, 3600); if (!rl.ok) return { ok: false, error: 'Too many certificates in one hour. Continue a little later.' };
  await db.connect();
  const tpl = await loadTemplate(templateId);
  if (!tpl) return { ok: false, error: 'The template no longer exists.' };
  const results: BatchRowResult[] = [];
  for (const raw of rows) {
    const p = rowSchema.safeParse(raw);
    if (!p.success) { results.push({ ok: false, error: 'This row could not be read.' }); continue; }
    try {
      const r = await issueCertificate(tpl, p.data, { sendEmail: Boolean(opts.sendEmail), batch, actor: auth.user.email, allowDuplicate: Boolean(opts.allowDuplicate) });
      results.push(r.ok ? { ok: true, certId: r.certId, warnings: r.warnings } : { ok: false, error: r.error });
    } catch { results.push({ ok: false, error: 'Unexpected error. This row was not issued.' }); }
  }
  await audit(auth.user, 'cert.issue.batch', `batch:${batch}`, { issued: results.filter((r) => r.ok).length, failed: results.filter((r) => !r.ok).length });
  return { ok: true, results };
}
export async function newBatchId(): Promise<string> { return randomBytes(6).toString('hex'); }

export async function certBulk(_p: ActionState, fd: FormData): Promise<ActionState> {
  const auth = await authorize('certificates.issue'); if (!auth.ok) return fail(auth.error);
  const ids = fd.getAll('ids').map(String).filter(isId).slice(0, 200), action = str(fd, 'bulk', 20), reason = str(fd, 'reason', 300);
  if (!ids.length) return fail('Select at least one certificate.');
  await db.connect();
  if (action === 'revoke') {
    if (reason.length < 3) return fail('Write the reason for revoking (next to the action). It is shown on the verification page.');
    const r = await Certificate.updateMany({ _id: { $in: ids }, status: 'issued' }, { $set: { status: 'revoked', revokedReason: reason, revokedAt: new Date(), revokedBy: auth.user.email } });
    await audit(auth.user, 'cert.revoke', 'certificates', { count: r.modifiedCount, reason });
    return ok(`${r.modifiedCount} revoked.`);
  }
  if (action === 'restore') {
    const r = await Certificate.updateMany({ _id: { $in: ids }, status: 'revoked' }, { $set: { status: 'issued', revokedReason: '', revokedAt: null, revokedBy: '' } });
    await audit(auth.user, 'cert.restore', 'certificates', { count: r.modifiedCount });
    return ok(`${r.modifiedCount} restored.`);
  }
  if (action === 'email') {
    if (ids.length > 40) return fail('Email at most 40 at a time.');
    let sent = 0; const problems = new Set<string>();
    for (const c of await Certificate.find({ _id: { $in: ids }, status: 'issued' }).lean()) { const r = await emailCertificate(c); if (r.ok) sent++; else problems.add(r.error); }
    await audit(auth.user, 'cert.email', 'certificates', { sent });
    const msg = `${sent} emailed.${problems.size ? `\n${[...problems].join('\n')}` : ''}`;
    return sent ? ok(msg) : fail(msg);
  }
  return fail('Choose what to do with the selected certificates.');
}

export async function setRevoked(_p: ActionState, fd: FormData): Promise<ActionState> {
  const auth = await authorize('certificates.issue'); if (!auth.ok) return fail(auth.error);
  const id = str(fd, 'id', 24), revoke = str(fd, 'do') === 'revoke', reason = str(fd, 'reason', 300);
  if (!isId(id)) return fail('Invalid certificate.');
  if (revoke && reason.length < 3) return fail('Write the reason. It is shown on the public verification page.', { reason: 'Required' });
  await db.connect();
  const c = await Certificate.findByIdAndUpdate(id, { $set: revoke ? { status: 'revoked', revokedReason: reason, revokedAt: new Date(), revokedBy: auth.user.email } : { status: 'issued', revokedReason: '', revokedAt: null, revokedBy: '' } }).lean();
  if (!c) return fail('Certificate not found.');
  await audit(auth.user, revoke ? 'cert.revoke' : 'cert.restore', `cert:${c.certId}`, { reason });
  return ok(revoke ? 'Revoked. The verification page now says so.' : 'Restored. It verifies as valid again.');
}
export async function emailOne(id: string): Promise<ActionState> {
  const auth = await authorize('certificates.issue'); if (!auth.ok) return fail(auth.error);
  if (!isId(id)) return fail('Invalid certificate.');
  await db.connect();
  const c = await Certificate.findById(id).lean();
  if (!c) return fail('Certificate not found.');
  if (c.status === 'revoked') return fail('This certificate is revoked.');
  const r = await emailCertificate(c);
  if (!r.ok) return fail(r.error);
  await audit(auth.user, 'cert.email', `cert:${c.certId}`);
  return ok('Emailed.');
}
