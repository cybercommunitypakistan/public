// =============================================================================
// FILE: modules/ambassadors/access.ts — who may see and do what in the portal
//
// A designation is a job title. What it lets someone do is its list of
// capabilities, and WHERE they may do it is the unit they were appointed to
// plus everything below that unit. SecureHer designations reach only the
// SecureHer members inside that area. Nothing is decided by the title's name.
// =============================================================================
import 'server-only';
import { cache } from 'react';
import { redirect } from 'next/navigation';
import type { Types } from 'mongoose';
import { getCurrentUser, type CurrentUser } from '@/lib/auth/session';
import { ACCESS_STATUSES, type Capability } from './config';
import { Appointment, Member, OrgUnit, type IDesignation, type IMember, type IOrgUnit } from './models';

export type Appt = { id: string; acting: boolean; primary: boolean; startAt: Date; designation: Pick<IDesignation, 'name' | 'tier' | 'wing' | 'isLead' | 'capabilities' | 'responsibilities'>; unit: Pick<IOrgUnit, '_id' | 'name' | 'type'> };
export type Me = { user: CurrentUser; member: IMember; appts: Appt[]; caps: Set<Capability>; isLeader: boolean; title: string };

/** The signed-in ambassador, or why there isn't one. */
export const getMe = cache(async (): Promise<{ me: Me } | { me: null; reason: 'signed_out' | 'no_member' | 'no_access'; user: CurrentUser | null }> => {
  const user = await getCurrentUser();
  if (!user) return { me: null, reason: 'signed_out', user: null };
  if (!user.permissions.includes('portal.access')) return { me: null, reason: 'no_member', user };
  const member = await Member.findOne({ user: user.id }).lean<IMember>();
  if (!member) return { me: null, reason: 'no_member', user };
  if (!ACCESS_STATUSES.includes(member.status)) return { me: null, reason: 'no_access', user };
  const raw = await Appointment.find({ member: member._id, status: 'active' }).sort({ primary: -1, startAt: 1 })
    .populate<{ designation: Appt['designation'] | null }>('designation', 'name tier wing isLead capabilities responsibilities active')
    .populate<{ unit: Appt['unit'] | null }>('unit', 'name type').lean();
  // a switched-off designation keeps the title but loses its rights
  const appts: Appt[] = raw.filter((a) => a.designation && a.unit).map((a) => ({ id: String(a._id), acting: a.acting, primary: a.primary, startAt: a.startAt, unit: a.unit!,
    designation: { ...a.designation!, capabilities: (a.designation as { active?: boolean }).active === false ? [] : a.designation!.capabilities ?? [] } }));
  const caps = new Set(appts.flatMap((a) => a.designation.capabilities as Capability[]));
  const first = appts[0];
  return { me: { user, member, appts, caps, isLeader: caps.size > 0, title: first ? `${first.acting ? 'Acting ' : ''}${first.designation.name}` : 'Ambassador' } };
});

/** For portal pages. Sends people to the right place until password + profile + photo are done. */
export async function requireMe(opts: { onboarding?: boolean } = {}): Promise<Me> {
  const r = await getMe();
  if (!r.me) redirect(r.reason === 'signed_out' ? '/portal/login' : `/portal/login?why=${r.reason}`);
  const ready = !r.me.user.mustChangePassword && Boolean(r.me.member.profileCompletedAt) && Boolean(r.me.member.photoKey);
  if (!ready && !opts.onboarding) redirect('/portal/welcome');
  return r.me;
}
/** For portal server actions: same gate, but answers with an error instead of redirecting. */
export async function authMe(cap?: Capability): Promise<{ ok: true; me: Me } | { ok: false; error: string }> {
  const r = await getMe();
  if (!r.me) return { ok: false, error: 'Your session has expired. Sign in again.' };
  if (r.me.user.mustChangePassword || !r.me.member.profileCompletedAt || !r.me.member.photoKey) return { ok: false, error: 'Finish setting up your account first.' };
  if (cap && !r.me.caps.has(cap)) return { ok: false, error: 'Your current role doesn’t allow that.' };
  return { ok: true, me: r.me };
}

/** Units the member may use a capability in: `all` for every member there, `secureHer` for SecureHer members only. */
export const scopeUnits = cache(async (cap: Capability): Promise<{ all: string[]; secureHer: string[] }> => {
  const r = await getMe();
  const out = { all: new Set<string>(), secureHer: new Set<string>() };
  if (!r.me) return { all: [], secureHer: [] };
  for (const a of r.me.appts) {
    if (!(a.designation.capabilities as string[]).includes(cap)) continue;
    const ids = [String(a.unit._id), ...(await OrgUnit.find({ ancestors: a.unit._id }).select('_id').lean()).map((u) => String(u._id))];
    ids.forEach((i) => out[a.designation.wing === 'secureher' ? 'secureHer' : 'all'].add(i));
  }
  return { all: [...out.all], secureHer: [...out.secureHer].filter((i) => !out.all.has(i)) };
});

/** Mongo filter on Member for "people I may use this capability on". Never matches the member themselves. */
export async function scopeFilter(cap: Capability): Promise<Record<string, unknown>> {
  const r = await getMe();
  const s = await scopeUnits(cap);
  if (!r.me || (!s.all.length && !s.secureHer.length)) return { _id: null };
  return { _id: { $ne: r.me.member._id }, $or: [{ units: { $in: s.all } }, { units: { $in: s.secureHer }, secureHer: true }] };
}
export async function inScope(cap: Capability, memberId: string | Types.ObjectId): Promise<boolean> {
  const f = await scopeFilter(cap);
  return Boolean(await Member.exists({ $and: [{ _id: memberId }, f] }));
}
export async function scopedMemberIds(cap: Capability): Promise<Types.ObjectId[]> {
  return (await Member.find(await scopeFilter(cap)).select('_id').lean()).map((m) => m._id);
}

/** The member's own units plus every unit above them (used for "is this announcement / task meant for me?"). */
export const myUnitChain = cache(async (): Promise<string[]> => {
  const r = await getMe();
  if (!r.me || !r.me.member.units.length) return [];
  const units = await OrgUnit.find({ _id: { $in: r.me.member.units } }).select('ancestors').lean();
  return [...new Set(units.flatMap((u) => [String(u._id), ...u.ancestors.map(String)]))];
});
