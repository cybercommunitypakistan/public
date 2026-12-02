// FILE: modules/ambassadors/query.ts — list filters shared by the admin pages and the CSV exports
import { isId } from '@/lib/admin/result';
import { APPLICATION_STATUSES, MEMBER_STATUSES } from './config';
import { Appointment, OrgUnit } from './models';

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
type SP = Record<string, string | undefined>;

export async function memberFilter(sp: SP) {
  const f: Record<string, unknown> = {};
  const q = (sp.q ?? '').trim().slice(0, 80);
  if (q) { const r = new RegExp(esc(q), 'i'); f.$or = [{ name: r }, { email: r }, { ambassadorId: r }, { city: r }, { institutionName: r }]; }
  if (sp.status && MEMBER_STATUSES.some((s) => s[0] === sp.status)) f.status = sp.status;
  if (sp.wing === 'secureher') f.secureHer = true;
  if (sp.unit === 'none') f.primaryUnit = null;
  else if (isId(sp.unit)) f.units = { $in: [sp.unit, ...(await OrgUnit.find({ ancestors: sp.unit }).select('_id').lean()).map((u) => u._id)] };
  if (isId(sp.designation)) f._id = { $in: await Appointment.distinct('member', { designation: sp.designation, status: 'active' }) };
  if (sp.profile === 'incomplete') f.profileCompletedAt = null;
  return f;
}
export function applicationFilter(sp: SP) {
  const f: Record<string, unknown> = {};
  const q = (sp.q ?? '').trim().slice(0, 80);
  if (q) { const r = new RegExp(esc(q), 'i'); f.$or = [{ name: r }, { email: r }, { city: r }, { institution: r }]; }
  if (sp.status && APPLICATION_STATUSES.some((s) => s[0] === sp.status)) f.status = sp.status;
  else if (sp.status !== 'all') f.status = { $nin: ['approved', 'rejected'] };
  if (sp.wing === 'secureher') f.secureHer = true;
  if (sp.city) f.city = new RegExp(`^${esc(sp.city.slice(0, 80))}$`, 'i');
  if (sp.level) f.level = sp.level.slice(0, 40);
  if (sp.domain) f.domain = sp.domain.slice(0, 60);
  return f;
}
