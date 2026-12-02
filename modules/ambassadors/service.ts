// =============================================================================
// FILE: modules/ambassadors/service.ts — the programme's business rules
// Used by the admin actions, the portal actions and the seed. Nothing in here
// checks who is calling: callers must authorise first (see access.ts / actions).
// =============================================================================
import 'server-only';
import { randomInt } from 'node:crypto';
import type { Types } from 'mongoose';
import { db } from '@/lib/db';
import { Role, User } from '@/lib/models';
import { DEFAULT_ROLES } from '@/lib/auth/permissions';
import { hashPassword } from '@/lib/auth/password';
import { revokeUserSessions } from '@/lib/auth/session';
import { mailConfigured, sendMail } from '@/lib/mail';
import { ACCESS_STATUSES, DEFAULT_AWARDS, INSTITUTION_TYPES, UNIT_TYPES } from './config';
import { AmbCounter, AmbSettings, Appointment, Designation, Member, Notification, OrgUnit, PointsEntry, type IAmbSettings, type IDesignation, type IMember, type IOrgUnit } from './models';

export const siteUrl = () => (process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000').replace(/\/$/, '');
type Id = string | Types.ObjectId;

// ---------- settings -------------------------------------------------------------------
export async function getSettings(): Promise<IAmbSettings> {
  await db.connect();
  type Raw = Omit<IAmbSettings, 'unitTypes'> & { unitTypes: { key: string; label: string }[] };
  let raw = await AmbSettings.findOne().lean<Raw>();
  if (!raw) raw = (await AmbSettings.create({ unitTypes: UNIT_TYPES.map(([key, label]) => ({ key, label })), institutionTypes: INSTITUTION_TYPES, awards: DEFAULT_AWARDS } as never)).toObject() as unknown as Raw;
  const types = (raw.unitTypes ?? []).filter((t) => t?.key).map((t) => [t.key, t.label || t.key] as [string, string]);
  return { ...raw, unitTypes: types.length ? types : UNIT_TYPES, institutionTypes: raw.institutionTypes?.length ? raw.institutionTypes : INSTITUTION_TYPES, awards: raw.awards?.length ? raw.awards : DEFAULT_AWARDS };
}
/** Recruitment is open when the switch is on and the closing date (if any) has not passed. */
export const applicationsOpen = (s: Pick<IAmbSettings, 'applicationsOpen' | 'closesAt'>) => s.applicationsOpen && (!s.closesAt || s.closesAt.getTime() > Date.now());

// ---------- units ----------------------------------------------------------------------
export async function unitOptions(filter: Record<string, unknown> = {}): Promise<{ id: string; label: string; type: string; name: string; depth: number }[]> {
  const all = await OrgUnit.find({ status: 'active' }).select('name type parent ancestors').sort({ name: 1 }).lean();
  const byId = new Map(all.map((u) => [String(u._id), u]));
  const wanted = Object.keys(filter).length ? new Set((await OrgUnit.find({ status: 'active', ...filter }).select('_id').lean()).map((u) => String(u._id))) : null;
  return all.filter((u) => !wanted || wanted.has(String(u._id)))
    .map((u) => ({ id: String(u._id), name: u.name, type: u.type, depth: u.ancestors.length, label: [...u.ancestors.map((a) => byId.get(String(a))?.name).filter(Boolean), u.name].join(' › ') }))
    .sort((a, b) => a.label.localeCompare(b.label));
}
/** ids of a unit and everything below it */
export async function subtreeIds(unitIds: Id[]): Promise<string[]> {
  if (!unitIds.length) return [];
  const below = await OrgUnit.find({ ancestors: { $in: unitIds } }).select('_id').lean();
  return [...new Set([...unitIds.map(String), ...below.map((u) => String(u._id))])];
}
export async function createUnit(d: { name: string; type: string; parent?: string | null; code?: string; province?: string; city?: string; objectives?: string; meta?: IOrgUnit['meta'] }) {
  const parent = d.parent ? await OrgUnit.findById(d.parent).select('ancestors province city').lean() : null;
  if (d.parent && !parent) throw new Error('The parent unit no longer exists.');
  return OrgUnit.create({ ...d, parent: parent?._id ?? null, ancestors: parent ? [...parent.ancestors, parent._id] : [], province: d.province || parent?.province || '', city: d.city || parent?.city || '' });
}
export async function moveUnit(unitId: string, parentId: string | null): Promise<string | null> {
  const unit = await OrgUnit.findById(unitId).lean();
  if (!unit) return 'Unit not found.';
  if (String(unit.parent ?? '') === (parentId ?? '')) return null;
  const parent = parentId ? await OrgUnit.findById(parentId).lean() : null;
  if (parentId && !parent) return 'The new parent no longer exists.';
  if (parent && (String(parent._id) === unitId || parent.ancestors.some((a) => String(a) === unitId))) return 'A unit can’t be moved underneath itself.';
  const anc = parent ? [...parent.ancestors, parent._id] : [];
  await OrgUnit.updateOne({ _id: unitId }, { $set: { parent: parent?._id ?? null, ancestors: anc } });
  for (const child of await OrgUnit.find({ ancestors: unit._id }).select('ancestors').lean()) {
    const i = child.ancestors.findIndex((a) => String(a) === unitId);
    await OrgUnit.updateOne({ _id: child._id }, { $set: { ancestors: [...anc, ...child.ancestors.slice(i)] } });
  }
  return null;
}

// ---------- members --------------------------------------------------------------------
async function nextAmbassadorId(prefix: string): Promise<string> {
  const c = await AmbCounter.findOneAndUpdate({ key: 'member' }, { $inc: { seq: 1 } }, { upsert: true, returnDocument: 'after' }).lean();
  return `${prefix}-${String(c!.seq).padStart(4, '0')}`;
}
/** 14 characters, no look-alikes (0/O, 1/l/I), always passes the password policy. */
export function tempPassword(): string {
  const sets = ['abcdefghjkmnpqrstuvwxyz', 'ABCDEFGHJKMNPQRSTUVWXYZ', '23456789', '#%+=?'];
  const out = sets.map((s) => s[randomInt(s.length)]);
  const all = sets.slice(0, 3).join('');
  while (out.length < 14) out.push(all[randomInt(all.length)]);
  for (let i = out.length - 1; i > 0; i--) { const j = randomInt(i + 1); [out[i], out[j]] = [out[j], out[i]]; }
  return out.join('');
}
async function ambassadorRole() {
  const def = DEFAULT_ROLES.find((r) => r.slug === 'ambassador')!;
  return (await Role.findOne({ slug: 'ambassador' }).lean()) ?? (await Role.create({ ...def, system: true })).toObject();
}

export type NewMember = {
  name: string; email: string; phone?: string; city?: string; province?: string; country?: string; institutionName?: string; educationStatus?: string; fieldOfStudy?: string; linkedin?: string;
  level?: string; domain?: string; secureHer?: boolean; experience?: string; leadership?: string; application?: Id | null;
  designation?: string | null; unit?: string | null; sendEmail?: boolean;
};
export type NewMemberResult = { ok: true; member: IMember; password: string | null; mailed: boolean; linked: boolean; warning?: string } | { ok: false; error: string };

/**
 * Creates the account + the permanent ambassador record, appoints them and emails the sign-in details.
 * `password` is returned ONLY when the email could not be sent, so the admin can pass it on by hand.
 */
export async function createMember(d: NewMember, actor: string): Promise<NewMemberResult> {
  await db.connect();
  const email = d.email.trim().toLowerCase();
  let user = await User.findOne({ email }).lean();
  if (user && (await Member.exists({ user: user._id }))) return { ok: false, error: `${email} already has an ambassador record.` };
  const linked = Boolean(user);
  let password: string | null = null;
  if (!user) {
    password = tempPassword();
    const role = await ambassadorRole();
    user = (await User.create({ email, name: d.name, role: role._id, passwordHash: await hashPassword(password), mustChangePassword: true })).toObject();
  }
  const settings = await getSettings();
  let member: IMember | null = null;
  for (let attempt = 0; attempt < 6 && !member; attempt++) {
    try {
      member = (await Member.create({
        user: user._id, ambassadorId: await nextAmbassadorId(settings.idPrefix || 'CCP-AMB'), name: d.name, email, phone: d.phone, city: d.city, province: d.province, country: d.country || 'Pakistan',
        institutionName: d.institutionName, educationStatus: d.educationStatus, fieldOfStudy: d.fieldOfStudy, linkedin: d.linkedin, level: d.level, domain: d.domain,
        secureHer: Boolean(d.secureHer), experience: d.experience, leadership: d.leadership, application: d.application ?? null, status: 'onboarding',
      })).toObject() as IMember;
    } catch (e) {
      const dup = (e as { code?: number; keyPattern?: Record<string, unknown> });
      if (dup.code === 11000 && dup.keyPattern?.ambassadorId) continue;   // two creations raced for the same number: take the next one
      if (!linked) await User.deleteOne({ _id: user._id });
      return { ok: false, error: dup.code === 11000 ? `${email} already has an ambassador record.` : 'Could not create the ambassador record.' };
    }
  }
  if (!member) { if (!linked) await User.deleteOne({ _id: user._id }); return { ok: false, error: 'Could not reserve an ambassador ID. Try again.' }; }

  let warning: string | undefined;
  let role = '';
  if (d.unit) {
    const desig = d.designation ? await Designation.findById(d.designation).lean() : await Designation.findOne({ slug: 'ambassador' }).lean();
    if (desig) {
      const r = await appoint({ member: String(member._id), designation: String(desig._id), unit: d.unit, primary: true, actor });
      if (!r.ok) warning = `Created, but not appointed: ${r.error}`; else role = r.label;
    }
  }
  let mailed = false;
  if (d.sendEmail !== false && mailConfigured()) {
    mailed = await sendMail(email, 'Welcome to the CCP Ambassador Programme', [
      `Hi ${d.name},`,
      `You have been added to the CCP Ambassador Programme${role ? ` as ${role}` : ''}. Your ambassador ID is ${member.ambassadorId} — it is yours permanently.`,
      ...(password ? [`Sign in at ${siteUrl()}/portal/login`, `Email: ${email}`, `Temporary password: ${password}`, 'You will be asked to choose your own password, then to complete your profile and add a profile photo before you can continue.']
        : [`Sign in at ${siteUrl()}/portal/login with the account you already have on the CCP website.`]),
      'If you were not expecting this email, reply to let us know.',
    ]);
  }
  return { ok: true, member, password: mailed ? null : password, mailed, linked, warning };
}

/** Recompute the denormalised fields on a member from their active appointments. */
export async function syncMember(memberId: Id) {
  const appts = await Appointment.find({ member: memberId, status: 'active' }).select('unit primary').sort({ primary: -1, startAt: 1 }).lean();
  await Member.updateOne({ _id: memberId }, { $set: { units: [...new Set(appts.map((a) => String(a.unit)))], primaryUnit: appts[0]?.unit ?? null } });
}

export async function appoint(d: { member: string; designation: string; unit: string; acting?: boolean; startAt?: Date; note?: string; primary?: boolean; replace?: boolean; actor: string }):
  Promise<{ ok: true; label: string } | { ok: false; error: string }> {
  const [member, desig, unit] = await Promise.all([Member.findById(d.member).select('name primaryUnit status').lean(), Designation.findById(d.designation).lean(), OrgUnit.findById(d.unit).lean()]);
  if (!member || !desig || !unit) return { ok: false, error: 'Member, designation or unit not found.' };
  if (!desig.active) return { ok: false, error: `“${desig.name}” is switched off.` };
  if (unit.status !== 'active') return { ok: false, error: `${unit.name} is archived.` };
  desig.unitTypes ??= [];
  if (desig.unitTypes.length && !desig.unitTypes.includes(unit.type)) return { ok: false, error: `“${desig.name}” can only be held in: ${desig.unitTypes.join(', ')}. ${unit.name} is a ${unit.type}.` };
  if (await Appointment.exists({ member: d.member, designation: d.designation, unit: d.unit, status: 'active' })) return { ok: false, error: `${member.name} already holds this position.` };
  if (desig.isLead && !d.acting) {
    const holders = await Appointment.find({ designation: d.designation, unit: d.unit, status: 'active', acting: false }).populate<{ member: { name: string } }>('member', 'name').lean();
    if (holders.length && !d.replace) return { ok: false, error: `${unit.name} already has a ${desig.name} (${holders.map((h) => h.member?.name).join(', ')}). Tick “replace the current holder”, or appoint as acting.` };
    for (const h of holders) await endAppointment(String(h._id), `Replaced by ${member.name}`);
  }
  const primary = Boolean(d.primary) || !member.primaryUnit;
  if (primary) await Appointment.updateMany({ member: d.member, primary: true }, { $set: { primary: false } });
  await Appointment.create({ member: d.member, designation: d.designation, unit: d.unit, acting: Boolean(d.acting), startAt: d.startAt ?? new Date(), note: d.note ?? '', primary, appointedBy: d.actor });
  await syncMember(d.member);
  const label = `${d.acting ? 'Acting ' : ''}${desig.name}, ${unit.name}`;
  await notify([d.member], 'New appointment', `You are now ${label}.`, '/portal/organization');
  return { ok: true, label };
}
export async function endAppointment(id: string, reason = '') {
  const a = await Appointment.findOneAndUpdate({ _id: id, status: 'active' }, { $set: { status: 'ended', endAt: new Date(), endedReason: reason.slice(0, 300), primary: false } }).lean();
  if (!a) return false;
  const next = await Appointment.findOne({ member: a.member, status: 'active' }).sort({ startAt: 1 }).select('_id').lean();
  if (a.primary && next) await Appointment.updateOne({ _id: next._id }, { $set: { primary: true } });
  await syncMember(a.member);
  return true;
}

/** Changes the lifecycle status. Leaving the programme ends appointments and closes portal access; history stays. */
export async function setMemberStatus(memberId: Id, status: string, note: string) {
  const m = await Member.findByIdAndUpdate(memberId, { $set: { status, statusNote: note.slice(0, 300) } }).lean();
  if (!m) return false;
  const access = ACCESS_STATUSES.includes(status);
  if (['resigned', 'terminated', 'alumni'].includes(status)) {
    for (const a of await Appointment.find({ member: memberId, status: 'active' }).select('_id').lean()) await endAppointment(String(a._id), `Member ${status}`);
  }
  // only pure ambassador accounts are switched off: a staff account that is also a member keeps its admin access
  const user = await User.findById(m.user).populate<{ role: { slug: string } }>('role', 'slug').lean();
  if (user?.role?.slug === 'ambassador') {
    await User.updateOne({ _id: user._id }, { $set: { status: access ? 'active' : 'disabled' } });
    if (!access) await revokeUserSessions(String(user._id));
  }
  return true;
}

export async function resetMemberPassword(memberId: Id): Promise<{ ok: true; password: string | null; mailed: boolean } | { ok: false; error: string }> {
  const m = await Member.findById(memberId).select('user name email').lean();
  const user = m && (await User.findById(m.user).populate<{ role: { slug: string } }>('role', 'slug').lean());
  if (!m || !user) return { ok: false, error: 'Member not found.' };
  if (user.role?.slug !== 'ambassador') return { ok: false, error: 'This member also has a staff account. Reset their password from Users instead.' };
  const password = tempPassword();
  await User.updateOne({ _id: user._id }, { $set: { passwordHash: await hashPassword(password), passwordChangedAt: new Date(), mustChangePassword: true, failedLogins: 0, lockedUntil: null } });
  await revokeUserSessions(String(user._id));
  const mailed = await sendMail(m.email, 'Your CCP ambassador portal password was reset', [`Hi ${m.name},`, `Sign in at ${siteUrl()}/portal/login`, `Temporary password: ${password}`, 'You will be asked to choose a new password straight away.']);
  return { ok: true, password: mailed ? null : password, mailed };
}

// ---------- notifications + points -----------------------------------------------------
export async function notify(memberIds: Id[], title: string, body = '', href = '/portal') {
  const ids = [...new Set(memberIds.map(String))].filter(Boolean);
  if (!ids.length) return;
  try { await Notification.insertMany(ids.map((member) => ({ member, title: title.slice(0, 160), body: body.slice(0, 400), href }))); } catch (e) { console.error('[amb] notify', e); }
}
/** Points are only ever written here, after a human verified something. */
export async function addPoints(memberId: Id, points: number, reason: string, by: string) {
  const p = Math.round(points);
  if (!p) return;
  await PointsEntry.create({ member: memberId, points: p, reason: reason.slice(0, 200), by });
  await Member.updateOne({ _id: memberId }, { $inc: { points: p } });
}

// ---------- reporting line -------------------------------------------------------------
/** Who a member answers to: an explicit manager if one is set, otherwise the lead of their unit, otherwise the lead of the closest unit above. */
export async function managerOf(member: Pick<IMember, '_id' | 'manager' | 'primaryUnit' | 'secureHer'>): Promise<Pick<IMember, '_id' | 'name' | 'ambassadorId' | 'photoKey' | 'photoV' | 'email'> & { role: string } | null> {
  const sel = 'name ambassadorId photoKey photoV email';
  if (member.manager) {
    const m = await Member.findById(member.manager).select(sel).lean();
    if (m) return { ...m, role: 'Assigned manager' };
  }
  if (!member.primaryUnit) return null;
  const unit = await OrgUnit.findById(member.primaryUnit).select('ancestors').lean();
  if (!unit) return null;
  const chain = [unit._id, ...[...unit.ancestors].reverse()];
  const leadIds = (await Designation.find({ isLead: true, active: true, wing: 'ccp' }).select('_id').lean()).map((d) => d._id);
  const appts = await Appointment.find({ unit: { $in: chain }, designation: { $in: leadIds }, status: 'active', member: { $ne: member._id } })
    .populate<{ designation: Pick<IDesignation, 'name' | 'order'> }>('designation', 'name order').populate<{ unit: Pick<IOrgUnit, '_id' | 'name'> }>('unit', 'name').lean();
  for (const u of chain) {
    const here = appts.filter((a) => String(a.unit?._id ?? '') === String(u)).sort((a, b) => (a.designation?.order ?? 0) - (b.designation?.order ?? 0))[0];
    if (!here) continue;
    const m = await Member.findOne({ _id: here.member, status: { $in: ACCESS_STATUSES } }).select(sel).lean();
    if (m) return { ...m, role: `${here.acting ? 'Acting ' : ''}${here.designation?.name}, ${here.unit?.name}` };
  }
  return null;
}
