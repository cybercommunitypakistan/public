// FILE: modules/certificates/query.ts — list filters shared by the admin page and the CSV export
import { isId } from '@/lib/admin/result';

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function certFilter(sp: Record<string, string | undefined>) {
  const f: Record<string, unknown> = {};
  const q = (sp.q ?? '').trim().slice(0, 80);
  if (q) f.$or = [{ certId: new RegExp(esc(q), 'i') }, { recipientName: new RegExp(esc(q), 'i') }, { recipientEmail: new RegExp(esc(q), 'i') }, { 'values.event': new RegExp(esc(q), 'i') }];
  if (sp.status === 'issued' || sp.status === 'revoked') f.status = sp.status;
  if (sp.kind && /^[a-z]{2,20}$/.test(sp.kind)) f.kind = sp.kind;
  if (isId(sp.template)) f.template = sp.template;
  if (sp.batch && /^[a-z0-9]{6,24}$/.test(sp.batch)) f.batch = sp.batch;
  if (sp.problem === '1') f.$and = [{ $or: [{ fileKey: null }, { emailError: { $ne: '' } }] }];
  return f;
}
