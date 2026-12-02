'use server';
// =============================================================================
// FILE: modules/ambassadors/actions/structure.ts — units, institutions, designations, settings
// =============================================================================
import { z } from 'zod';
import { db } from '@/lib/db';
import { authorize } from '@/lib/auth/guard';
import { audit } from '@/lib/audit';
import { parseCsv, pick } from '@/lib/csv';
import { slugify } from '@/lib/cms/slug';
import { bool, fail, isId, ok, str, zodFail } from '@/lib/admin/result';
import type { ActionState } from '@/components/admin/ActionForm';
import { ALL_CAPS, UNIT_TYPES } from '../config';
import { AmbSettings, Appointment, Designation, Member, OrgUnit, Task } from '../models';
import { createUnit, getSettings, moveUnit } from '../service';

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const same = (s: string) => new RegExp(`^${esc(s.trim())}$`, 'i');
const url = z.string().trim().max(200).refine((v) => !v || /^https?:\/\/[^\s<>"']+$/i.test(v), 'Start the link with https://');

const unitSchema = z.object({
  name: z.string().trim().min(2, 'Give the unit a name').max(140), type: z.string().trim().min(2).max(30), parent: z.string().refine((v) => !v || isId(v), 'Choose a parent from the list'),
  code: z.string().trim().max(20), province: z.string().trim().max(60), city: z.string().trim().max(80), objectives: z.string().trim().max(1000),
});
const metaSchema = z.object({
  institutionType: z.string().trim().max(40), campus: z.string().trim().max(120), address: z.string().trim().max(300), website: url,
  focalName: z.string().trim().max(80), focalEmail: z.string().trim().max(254).refine((v) => !v || /^\S+@\S+\.\S+$/.test(v), 'Not an email address'), focalPhone: z.string().trim().max(30),
  students: z.coerce.number().int().min(0).max(1_000_000), mou: z.string().trim().max(40), notes: z.string().trim().max(1500),
});
const metaFrom = (fd: FormData) => metaSchema.safeParse({ institutionType: str(fd, 'institutionType'), campus: str(fd, 'campus'), address: str(fd, 'address'), website: str(fd, 'website'), focalName: str(fd, 'focalName'),
  focalEmail: str(fd, 'focalEmail'), focalPhone: str(fd, 'focalPhone'), students: str(fd, 'students') || '0', mou: str(fd, 'mou'), notes: str(fd, 'notes', 1500) });

export async function saveUnit(_p: ActionState, fd: FormData): Promise<ActionState> {
  const auth = await authorize('amb.structure'); if (!auth.ok) return fail(auth.error);
  const id = str(fd, 'id', 24);
  const parsed = unitSchema.safeParse({ name: str(fd, 'name'), type: str(fd, 'type'), parent: str(fd, 'parent', 24), code: str(fd, 'code'), province: str(fd, 'province'), city: str(fd, 'city'), objectives: str(fd, 'objectives', 1000) });
  if (!parsed.success) return zodFail(parsed.error);
  const d = parsed.data;
  await db.connect();
  const types = (await getSettings()).unitTypes.map((t) => t[0]);
  if (!types.includes(d.type)) return fail('Unknown unit type.', { type: 'Choose a type' });
  let meta = {};
  if (d.type === 'institution') { const m = metaFrom(fd); if (!m.success) return zodFail(m.error); meta = m.data; }
  const dupe = await OrgUnit.exists({ name: same(d.name), type: d.type, parent: d.parent || null, _id: { $ne: isId(id) ? id : undefined } });
  if (dupe) return fail(`There is already a ${d.type} called “${d.name}” here.`, { name: 'Already exists' });
  try {
    if (isId(id)) {
      const err = await moveUnit(id, d.parent || null); if (err) return fail(err);
      const r = await OrgUnit.updateOne({ _id: id }, { $set: { name: d.name, type: d.type, code: d.code, province: d.province, city: d.city, objectives: d.objectives, ...(d.type === 'institution' ? { meta } : {}) } });
      if (!r.matchedCount) return fail('Unit not found.');
      await audit(auth.user, 'amb.unit.update', `unit:${d.name}`);
      return ok('Saved.');
    }
    const u = await createUnit({ ...d, parent: d.parent || null, meta });
    await audit(auth.user, 'amb.unit.create', `unit:${d.name}`, { type: d.type });
    return ok(`${d.name} added.`, fd.get('stay') ? undefined : `/admin/ambassadors/structure/${u._id}`);
  } catch (e) { return fail(e instanceof Error ? e.message : 'Could not save the unit.'); }
}

export async function archiveUnit(id: string, archive: boolean): Promise<ActionState> {
  const auth = await authorize('amb.structure'); if (!auth.ok) return fail(auth.error);
  if (!isId(id)) return fail('Invalid unit.');
  await db.connect();
  if (archive) {
    const [children, people] = await Promise.all([OrgUnit.countDocuments({ parent: id, status: 'active' }), Appointment.countDocuments({ unit: id, status: 'active' })]);
    if (children || people) return fail(`This unit still has ${children ? `${children} active unit(s) below it` : ''}${children && people ? ' and ' : ''}${people ? `${people} active appointment(s)` : ''}. Move or end those first.`);
  }
  await OrgUnit.updateOne({ _id: id }, { $set: { status: archive ? 'archived' : 'active' } });
  await audit(auth.user, archive ? 'amb.unit.archive' : 'amb.unit.restore', `unit:${id}`);
  return ok(archive ? 'Archived. History is kept.' : 'Restored.');
}
export async function deleteUnit(id: string): Promise<ActionState> {
  const auth = await authorize('amb.structure'); if (!auth.ok) return fail(auth.error);
  if (!isId(id)) return fail('Invalid unit.');
  await db.connect();
  const [children, appts, tasks] = await Promise.all([OrgUnit.countDocuments({ parent: id }), Appointment.countDocuments({ unit: id }), Task.countDocuments({ unit: id })]);
  if (children || appts || tasks) return fail('This unit has history (sub-units, appointments or tasks), so it can only be archived.');
  const u = await OrgUnit.findByIdAndDelete(id).lean();
  await audit(auth.user, 'amb.unit.delete', `unit:${u?.name ?? id}`);
  return ok('Deleted.');
}

/** CSV: name, type, city, province, campus, address, website, focal person, focal email, focal phone, students, mou, notes. Cities and provinces are created when missing. */
export async function importInstitutions(_p: ActionState, fd: FormData): Promise<ActionState> {
  const auth = await authorize('amb.structure'); if (!auth.ok) return fail(auth.error);
  const { rows, truncated } = parseCsv(String(fd.get('csv') ?? ''), 2000);
  if (!rows.length) return fail('The file has no rows.');
  await db.connect();
  let national = await OrgUnit.findOne({ type: 'national', status: 'active' }).sort({ createdAt: 1 }).lean();
  if (!national) national = (await createUnit({ name: 'Pakistan', type: 'national' })).toObject();
  let added = 0, updated = 0; const problems: string[] = [];
  const cache = new Map<string, string>();
  const ensure = async (name: string, type: string, parent: string, extra: object = {}) => {
    const key = `${type}|${parent}|${name.toLowerCase()}`;
    if (cache.has(key)) return cache.get(key)!;
    const found = await OrgUnit.findOne({ name: same(name), type, parent }).select('_id').lean();
    const id = String(found?._id ?? (await createUnit({ name, type, parent, ...extra }))._id);
    cache.set(key, id); return id;
  };
  for (const [i, r] of rows.entries()) {
    const name = pick(r, ['name', 'institution', 'university']).slice(0, 140), city = pick(r, ['city']).slice(0, 80), province = pick(r, ['province', 'state', 'region']).slice(0, 60);
    if (name.length < 2) { problems.push(`Row ${i + 2}: no name`); continue; }
    if (!city) { problems.push(`Row ${i + 2} (${name}): no city`); continue; }
    try {
      const prov = province ? await ensure(province, 'province', String(national._id), { province }) : String(national._id);
      const cityId = await ensure(city, 'city', prov, { province, city });
      const m = metaSchema.safeParse({ institutionType: pick(r, ['type', 'institution type']), campus: pick(r, ['campus']), address: pick(r, ['address']), website: pick(r, ['website', 'url']), focalName: pick(r, ['focal person', 'focal name', 'contact']),
        focalEmail: pick(r, ['focal email', 'contact email']), focalPhone: pick(r, ['focal phone', 'contact phone']), students: pick(r, ['students']).replace(/[^\d]/g, '') || '0', mou: pick(r, ['mou']), notes: pick(r, ['notes']) });
      if (!m.success) { problems.push(`Row ${i + 2} (${name}): ${m.error.issues[0]?.message}`); continue; }
      const existing = await OrgUnit.findOne({ name: same(name), type: 'institution', parent: cityId }).select('_id').lean();
      if (existing) { await OrgUnit.updateOne({ _id: existing._id }, { $set: { meta: m.data } }); updated++; }
      else { await createUnit({ name, type: 'institution', parent: cityId, province, city, meta: m.data }); added++; }
    } catch { problems.push(`Row ${i + 2} (${name}): could not be saved`); }
  }
  await audit(auth.user, 'amb.institutions.import', 'institutions', { added, updated, problems: problems.length });
  const msg = `${added} added, ${updated} updated${truncated ? ' (only the first 2000 rows were read)' : ''}.${problems.length ? `\n${problems.length} skipped:\n${problems.slice(0, 12).join('\n')}${problems.length > 12 ? '\n…' : ''}` : ''}`;
  return added || updated ? ok(msg) : fail(msg);
}

// ---------- designations ---------------------------------------------------------------
const desigSchema = z.object({
  name: z.string().trim().min(2).max(80), tier: z.string().trim().max(60), wing: z.enum(['ccp', 'secureher']), responsibilities: z.string().trim().max(1200), order: z.coerce.number().int().min(0).max(999),
});
export async function saveDesignation(_p: ActionState, fd: FormData): Promise<ActionState> {
  const auth = await authorize('amb.structure'); if (!auth.ok) return fail(auth.error);
  const id = str(fd, 'id', 24);
  const parsed = desigSchema.safeParse({ name: str(fd, 'name'), tier: str(fd, 'tier') || 'Custom', wing: str(fd, 'wing') || 'ccp', responsibilities: str(fd, 'responsibilities', 1200), order: str(fd, 'order') || '100' });
  if (!parsed.success) return zodFail(parsed.error);
  await db.connect();
  const types = (await getSettings()).unitTypes.map((t) => t[0]);
  const d = { ...parsed.data, unitTypes: fd.getAll('unitTypes').map(String).filter((t) => types.includes(t)), capabilities: fd.getAll('capabilities').map(String).filter((c) => (ALL_CAPS as string[]).includes(c)), isLead: bool(fd, 'isLead'), active: bool(fd, 'active') };
  if (await Designation.exists({ name: same(d.name), _id: { $ne: isId(id) ? id : undefined } })) return fail('A designation with this name already exists.', { name: 'Taken' });
  if (isId(id)) {
    const before = await Designation.findById(id).lean();
    if (!before) return fail('Designation not found.');
    if (before.slug === 'ambassador' && (!d.active || d.capabilities.length)) return fail('“Ambassador” is the base designation: it stays active and has no leadership capabilities.');
    await Designation.updateOne({ _id: id }, { $set: d });
    await audit(auth.user, 'amb.designation.update', `designation:${d.name}`, { capabilities: d.capabilities });
    return ok('Saved. Changes apply to everyone holding it from their next page load.');
  }
  let slug = slugify(d.name) || 'designation';
  if (await Designation.exists({ slug })) slug = `${slug}-${Date.now().toString(36)}`;
  await Designation.create({ ...d, slug });
  await audit(auth.user, 'amb.designation.create', `designation:${d.name}`, { capabilities: d.capabilities });
  return ok(`${d.name} created.`);
}
export async function deleteDesignation(id: string): Promise<ActionState> {
  const auth = await authorize('amb.structure'); if (!auth.ok) return fail(auth.error);
  if (!isId(id)) return fail('Invalid designation.');
  await db.connect();
  const d = await Designation.findById(id).lean();
  if (!d) return fail('Designation not found.');
  if (d.slug === 'ambassador') return fail('The base “Ambassador” designation can’t be deleted.');
  if (await Appointment.exists({ designation: id })) return fail('People hold or have held this designation, so it can’t be deleted. Switch it off instead.');
  await Designation.deleteOne({ _id: id });
  await audit(auth.user, 'amb.designation.delete', `designation:${d.name}`);
  return ok('Deleted.');
}

// ---------- settings -------------------------------------------------------------------
export async function setApplicationsOpen(open: boolean): Promise<ActionState> {
  const auth = await authorize('amb.applications'); if (!auth.ok) return fail(auth.error);
  const s = await getSettings();
  await AmbSettings.updateOne({ _id: s._id }, { $set: { applicationsOpen: open, ...(open && s.closesAt && s.closesAt.getTime() < Date.now() ? { closesAt: null } : {}) } });
  await audit(auth.user, open ? 'amb.applications.open' : 'amb.applications.close', 'settings');
  return ok(open ? 'Applications are open.' : 'Applications are closed.');
}
const lines = (v: string, max: number) => [...new Set(v.split('\n').map((l) => l.trim().slice(0, 80)).filter(Boolean))].slice(0, max);
export async function saveSettings(_p: ActionState, fd: FormData): Promise<ActionState> {
  const auth = await authorize('amb.settings'); if (!auth.ok) return fail(auth.error);
  const prefix = str(fd, 'idPrefix', 12).toUpperCase();
  if (!/^[A-Z][A-Z0-9-]{1,10}[A-Z0-9]$/.test(prefix)) return fail('The ID prefix needs 3–12 letters, digits or dashes, e.g. CCP-AMB.', { idPrefix: 'Invalid' });
  const closes = str(fd, 'closesAt', 20);
  const closesAt = closes ? new Date(`${closes}T23:59:59+05:00`) : null;
  if (closesAt && Number.isNaN(closesAt.getTime())) return fail('The closing date is not a valid date.', { closesAt: 'Invalid' });
  const s = await getSettings();
  // unit types: "key | Label" per line; the built-in keys can be relabelled but not removed (existing units use them)
  const custom = str(fd, 'unitTypes', 2000).split('\n').map((l) => l.split('|').map((x) => x.trim())).filter((p) => /^[a-z][a-z0-9_]{1,24}$/.test(p[0] ?? '')).map((p) => [p[0], (p[1] || p[0]).slice(0, 40)] as [string, string]);
  const inUse = await OrgUnit.distinct('type');
  const unitTypes = [...new Map([...UNIT_TYPES.filter((t) => ['national', 'province', 'city', 'institution'].includes(t[0]) || inUse.includes(t[0])), ...custom]).entries()].slice(0, 20);
  const missing = inUse.filter((t) => !unitTypes.some((u) => u[0] === t));
  if (missing.length) return fail(`Unit type(s) still in use and can’t be removed: ${missing.join(', ')}.`);
  await AmbSettings.updateOne({ _id: s._id }, { $set: {
    applicationIntro: str(fd, 'applicationIntro', 2000), closedMessage: str(fd, 'closedMessage', 500) || s.closedMessage, closesAt, idPrefix: prefix, welcomeNote: str(fd, 'welcomeNote', 1000),
    reportDay: str(fd, 'reportDay', 40), activityPoints: Math.max(0, Math.min(100, parseInt(str(fd, 'activityPoints'), 10) || 0)),
    awards: lines(str(fd, 'awards', 3000), 40), institutionTypes: lines(str(fd, 'institutionTypes', 1000), 20), unitTypes: unitTypes.map(([key, label]) => ({ key, label })),
  } });
  await audit(auth.user, 'amb.settings.update', 'settings');
  return ok('Settings saved.');
}

export async function setManager(_p: ActionState, fd: FormData): Promise<ActionState> {
  const auth = await authorize('amb.members'); if (!auth.ok) return fail(auth.error);
  const id = str(fd, 'member', 24), manager = str(fd, 'manager', 40).toUpperCase();
  if (!isId(id)) return fail('Invalid member.');
  await db.connect();
  if (!manager) { await Member.updateOne({ _id: id }, { $set: { manager: null } }); return ok('Reporting line is automatic again (lead of their unit).'); }
  const m = await Member.findOne({ ambassadorId: manager }).select('_id name').lean();
  if (!m) return fail(`No ambassador with ID ${manager}.`, { manager: 'Not found' });
  if (String(m._id) === id) return fail('A member can’t report to themselves.');
  await Member.updateOne({ _id: id }, { $set: { manager: m._id } });
  await audit(auth.user, 'amb.member.manager', `member:${id}`, { manager });
  return ok(`Now reports to ${m.name}.`);
}
