// =============================================================================
// FILE: modules/ambassadors/bridge.ts — the ONLY place this module touches the certificates module
// If you run the ambassador module without certificates, replace the three
// functions below with: `async () => []`, `async () => ({ ok:false, error:'…' })`, `async () => []`.
// =============================================================================
import 'server-only';
import { Certificate, CertTemplate, type ICertTemplate } from '@/modules/certificates/models';
import { issueCertificate } from '@/modules/certificates/service';

export async function certTemplates(): Promise<{ id: string; name: string }[]> {
  return (await CertTemplate.find({ active: true, w: { $gt: 0 } }).select('name').sort({ name: 1 }).lean()).map((t) => ({ id: String(t._id), name: t.name }));
}
export async function issueAwardCertificate(templateId: string, d: { name: string; email: string; ambassadorId: string; designation: string; title: string; event: string; memberRef: string }, actor: string, sendEmail: boolean) {
  const tpl = await CertTemplate.findById(templateId).lean<ICertTemplate>();
  if (!tpl) return { ok: false as const, error: 'The certificate template no longer exists.' };
  return issueCertificate(tpl, d, { sendEmail, actor, allowDuplicate: true });
}
export async function memberCertificates(memberId: string, email: string) {
  const list = await Certificate.find({ $or: [{ memberRef: memberId }, { recipientEmail: email }] }).select('certId title kind issuedAt status values').sort({ issuedAt: -1 }).limit(100).lean();
  return list.map((c) => ({ certId: c.certId, title: c.title, event: c.values?.event ?? '', issuedAt: c.issuedAt, status: c.status }));
}
