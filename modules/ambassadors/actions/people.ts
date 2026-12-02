'use server';
// =============================================================================
// FILE: modules/ambassadors/actions/people.ts — applications and members (admin side)
// =============================================================================
import { z } from 'zod';
import { db } from '@/lib/db';
import { User } from '@/lib/models';
import { authorize } from '@/lib/auth/guard';
import { audit } from '@/lib/audit';
import { parseCsv, pick, type CsvRow } from '@/lib/csv';
import { sendMail } from '@/lib/mail';
import { rateLimit } from '@/lib/security/rateLimit';
import { bool, fail, isId, ok, str, zodFail } from '@/lib/admin/result';
import type { ActionState } from '@/components/admin/ActionForm';
import { APPLICATION_STATUSES, MEMBER_STATUSES } from '../config';
import { Application, Appointment, Designation, Member, MemberNote, OrgUnit, type IApplication } from '../models';
import { addPoints, appoint, createMember, endAppointment, notify, resetMemberPassword, setMemberStatus, type NewMember } from '../service';

const yes = (v: string) => /^(y|yes|true|1)\b/i.test(v.trim());
const emailOk = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v) && v.length <= 254;
const creds = (list: { email: string; password: string | null }[]) => {
  const manual = list.filter((c) => c.password);
  return manual.length ? `\n\nEmail could not be sent for ${manual.length} account(s). Pass these on yourself — they are shown only once:\n${manual.map((c) => `${c.email}  →  ${c.password}`).join('\n')}` : '';
};

// ---------- applications ---------------------------------------------------------------
/** Maps one row of the Google Forms export (or our own export) to an application. */
function fromFormRow(r: CsvRow): Partial<IApplication> & { name: string; email: string } {
  const ts = pick(r, ['timestamp', 'submitted at', 'submitted']);
  const when = ts ? new Date(ts) : new Date();
  return {
    name: pick(r, ['full name', 'name']).slice(0, 80), email: pick(r, ['email address', 'email']).toLowerCase().slice(0, 254),
    phone: pick(r, ['whatsapp', 'phone', 'mobile']).slice(0, 30), country: pick(r, ['country']).slice(0, 60), city: pick(r, ['city']).slice(0, 80),
    educationStatus: pick(r, ['education or professional status', 'education status', 'education']).slice(0, 60), institution: pick(r, ['institution organization name', 'institution', 'organization']).slice(0, 160),
    fieldOfStudy: pick(r, ['current field of study or work', 'field of study', 'field']).slice(0, 120), linkedin: pick(r, ['linkedin profile url', 'linkedin']).slice(0, 200),
    level: pick(r, ['which status describes your level', 'level']).slice(0, 40), domain: pick(r, ['your primary domain', 'primary domain', 'domain']).slice(0, 60),
    contribution: pick(r, ['what have you done so far', 'contribution']).slice(0, 3000), motivation: pick(r, ['why you want to become', 'why do you want', 'motivation']).slice(0, 3000),
    plan30: pick(r, ['if selected', 'first 30 days', 'plan30', 'plan']).slice(0, 3000), otherCommunities: pick(r, ['are you an ambassador or member of any other', 'other communities']).slice(0, 300),
    initiative: pick(r, ['tell us about the time', 'initiative']).slice(0, 3000), anythingElse: pick(r, ['anything else']).slice(0, 2000),
    secureHer: yes(pick(r, ['do you also want to apply the same for ccp secureher', 'secureher', 'secure her'])), confirmed: Boolean(pick(r, ['please confirm the following', 'confirmed'])),
    submittedAt: Number.isNaN(when.getTime()) ? new Date() : when,
  };
}

export async function importApplications(_p: ActionState, fd: FormData): Promise<ActionState> {
  const auth = await authorize('amb.applications'); if (!auth.ok) return fail(auth.error);
  const { rows, truncated } = parseCsv(String(fd.get('csv') ?? ''), 5000);
  if (!rows.length) return fail('The file has no rows.');
  await db.connect();
  const existing = new Set((await Application.find().select('email').lean()).map((a) => a.email));
  const members = new Set((await Member.find().select('email').lean()).map((m) => m.email));
  const docs: object[] = []; const problems: string[] = []; let dupes = 0, already = 0;
  for (const [i, r] of rows.entries()) {
    const a = fromFormRow(r);
    if (a.name.length < 2 || !emailOk(a.email)) { problems.push(`Row ${i + 2}: ${a.name || 'no name'} — ${a.email ? 'email is not valid' : 'no email'}`); continue; }
    if (existing.has(a.email)) { dupes++; continue; }
    if (members.has(a.email)) { already++; continue; }
    existing.add(a.email);
    docs.push({ ...a, source: 'import', status: 'new' });
  }
  if (docs.length) await Application.insertMany(docs, { ordered: false });
  await audit(auth.user, 'amb.applications.import', 'applications', { added: docs.length, dupes, problems: problems.length });
  const msg = `${docs.length} application(s) imported.${dupes ? ` ${dupes} skipped (that email already applied).` : ''}${already ? ` ${already} skipped (already an ambassador).` : ''}${truncated ? ' Only the first 5000 rows were read.' : ''}`
    + (problems.length ? `\n${problems.length} row(s) could not be read:\n${problems.slice(0, 12).join('\n')}${problems.length > 12 ? '\n…' : ''}` : '');
  return docs.length ? ok(msg) : fail(msg);
}

export async function reviewApplication(_p: ActionState, fd: FormData): Promise<ActionState> {
  const auth = await authorize('amb.applications'); if (!auth.ok) return fail(auth.error);
  const id = str(fd, 'id', 24), status = str(fd, 'status', 20);
  if (!isId(id)) return fail('Invalid application.');
  if (!APPLICATION_STATUSES.some((s) => s[0] === status) || status === 'approved') return fail('Choose a status. To approve, use “Approve and create account”.');
  await db.connect();
  const app = await Application.findById(id).select('status name').lean();
  if (!app) return fail('Application not found.');
  if (app.status === 'approved') return fail('This applicant is already an ambassador.');
  await Application.updateOne({ _id: id }, { $set: { status, score: Math.max(0, Math.min(10, parseInt(str(fd, 'score'), 10) || 0)), notes: str(fd, 'notes', 2000), reviewedBy: auth.user.email, reviewedAt: new Date() } });
  await audit(auth.user, 'amb.application.review', `application:${app.name}`, { status });
  return ok('Saved.');
}

const appToMember = (a: IApplication, extra: Partial<NewMember>): NewMember => ({
  name: a.name, email: a.email, phone: a.phone, city: a.city, country: a.country, institutionName: a.institution, educationStatus: a.educationStatus, fieldOfStudy: a.fieldOfStudy, linkedin: a.linkedin,
  level: a.level, domain: a.domain, secureHer: a.secureHer, experience: a.contribution, leadership: a.initiative, application: a._id, ...extra,
});

export async function approveApplication(_p: ActionState, fd: FormData): Promise<ActionState> {
  const auth = await authorize('amb.applications'); if (!auth.ok) return fail(auth.error);
  const mem = await authorize('amb.members'); if (!mem.ok) return fail('Approving creates an account, which needs the “manage members” permission.');
  const id = str(fd, 'id', 24), unit = str(fd, 'unit', 24), designation = str(fd, 'designation', 24);
  if (!isId(id)) return fail('Invalid application.');
  if (unit && !isId(unit)) return fail('Choose a unit from the list.');
  await db.connect();
  const app = await Application.findById(id).lean<IApplication>();
  if (!app) return fail('Application not found.');
  if (app.status === 'approved') return fail('This applicant is already an ambassador.');
  const r = await createMember(appToMember(app, { unit: unit || null, designation: isId(designation) ? designation : null, sendEmail: bool(fd, 'sendEmail') }), auth.user.email);
  if (!r.ok) return fail(r.error);
  await Application.updateOne({ _id: id }, { $set: { status: 'approved', member: r.member._id, reviewedBy: auth.user.email, reviewedAt: new Date() } });
  await audit(auth.user, 'amb.application.approve', `member:${r.member.ambassadorId}`, { email: app.email });
  return ok(`${app.name} is now ${r.member.ambassadorId}. ${r.mailed ? 'Sign-in details were emailed.' : r.linked ? 'They sign in with their existing account.' : ''}${r.warning ? `\n${r.warning}` : ''}${creds([{ email: app.email, password: r.password }])}`,
    `/admin/ambassadors/members/${r.member._id}`);
}

export async function applicationsBulk(_p: ActionState, fd: FormData): Promise<ActionState> {
  const auth = await authorize('amb.applications'); if (!auth.ok) return fail(auth.error);
  const ids = fd.getAll('ids').map(String).filter(isId).slice(0, 200), action = str(fd, 'bulk', 20);
  if (!ids.length) return fail('Select at least one application.');
  await db.connect();
  if (action === 'delete') {
    const r = await Application.deleteMany({ _id: { $in: ids }, status: { $ne: 'approved' } });
    await audit(auth.user, 'amb.applications.delete', 'applications', { count: r.deletedCount });
    return ok(`${r.deletedCount} deleted.${r.deletedCount < ids.length ? ' Approved applications are kept as part of the member’s record.' : ''}`);
  }
  if (action === 'approve') {
    const mem = await authorize('amb.members'); if (!mem.ok) return fail('Approving creates accounts, which needs the “manage members” permission.');
    if (ids.length > 40) return fail('Approve at most 40 at a time, so every welcome email gets sent.');
    const unit = str(fd, 'unit', 24);
    const apps = await Application.find({ _id: { $in: ids }, status: { $ne: 'approved' } }).lean<IApplication[]>();
    const made: { email: string; password: string | null }[] = []; const problems: string[] = [];
    for (const app of apps) {
      const r = await createMember(appToMember(app, { unit: isId(unit) ? unit : null, sendEmail: true }), auth.user.email);
      if (!r.ok) { problems.push(`${app.name}: ${r.error}`); continue; }
      await Application.updateOne({ _id: app._id }, { $set: { status: 'approved', member: r.member._id, reviewedBy: auth.user.email, reviewedAt: new Date() } });
      made.push({ email: app.email, password: r.password });
      if (r.warning) problems.push(`${app.name}: ${r.warning}`);
    }
    await audit(auth.user, 'amb.applications.approve_bulk', 'applications', { created: made.length });
    const msg = `${made.length} ambassador account(s) created.${problems.length ? `\n${problems.join('\n')}` : ''}${creds(made)}`;
    return made.length ? ok(msg) : fail(msg);
  }
  const notifyThem = action === 'rejected_mail';
  const status = notifyThem ? 'rejected' : action;
  if (!APPLICATION_STATUSES.some((s) => s[0] === status) || status === 'approved') return fail('Choose what to do with the selected applications.');
  const targets = await Application.find({ _id: { $in: ids }, status: { $nin: ['approved', status] } }).select('name email').lean();
  await Application.updateMany({ _id: { $in: targets.map((t) => t._id) } }, { $set: { status, reviewedBy: auth.user.email, reviewedAt: new Date() } });
  let mailed = 0;
  if (notifyThem) for (const t of targets) if (await sendMail(t.email, 'Your CCP Ambassador application', [`Hi ${t.name},`, 'Thank you for applying to the CCP Ambassador Programme. We had more strong applications than places in this intake and are not able to offer you one this time.', 'You are welcome to apply again when the next intake opens.'])) mailed++;
  await audit(auth.user, 'amb.applications.status', 'applications', { status, count: targets.length });
  return ok(`${targets.length} moved to “${APPLICATION_STATUSES.find((s) => s[0] === status)![1]}”.${notifyThem ? ` ${mailed} emailed.` : ''}`);
}

// ---------- members --------------------------------------------------------------------
const memberSchema = z.object({
  name: z.string().trim().min(2, 'Enter their full name').max(80), email: z.string().trim().toLowerCase().refine(emailOk, 'Enter a valid email address'),
  phone: z.string().trim().max(30), city: z.string().trim().max(80), province: z.string().trim().max(60), institutionName: z.string().trim().max(160),
});
const basics = (fd: FormData) => memberSchema.safeParse({ name: str(fd, 'name'), email: str(fd, 'email'), phone: str(fd, 'phone'), city: str(fd, 'city'), province: str(fd, 'province'), institutionName: str(fd, 'institutionName') });

export async function createMemberAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const auth = await authorize('amb.members'); if (!auth.ok) return fail(auth.error);
  const parsed = basics(fd); if (!parsed.success) return zodFail(parsed.error);
  const unit = str(fd, 'unit', 24), designation = str(fd, 'designation', 24);
  if (designation && !unit) return fail('Choose the unit this designation is held in.', { unit: 'Required with a designation' });
  if ((unit && !isId(unit)) || (designation && !isId(designation))) return fail('Choose the unit and designation from the lists.');
  const r = await createMember({ ...parsed.data, secureHer: bool(fd, 'secureHer'), unit: unit || null, designation: designation || null, sendEmail: bool(fd, 'sendEmail') }, auth.user.email);
  if (!r.ok) return fail(r.error, { email: 'Already used' });
  await audit(auth.user, 'amb.member.create', `member:${r.member.ambassadorId}`, { email: parsed.data.email });
  return ok(`${parsed.data.name} is ${r.member.ambassadorId}. ${r.mailed ? 'Sign-in details were emailed.' : r.linked ? 'They sign in with their existing account.' : ''}${r.warning ? `\n${r.warning}` : ''}${creds([{ email: parsed.data.email, password: r.password }])}`,
    r.password || r.warning ? undefined : `/admin/ambassadors/members/${r.member._id}`);
}

/** CSV: name, email, phone, city, province, institution, designation, unit, secureher */
export async function importMembers(_p: ActionState, fd: FormData): Promise<ActionState> {
  const auth = await authorize('amb.members'); if (!auth.ok) return fail(auth.error);
  const { rows } = parseCsv(String(fd.get('csv') ?? ''), 151);
  if (!rows.length) return fail('The file has no rows.');
  if (rows.length > 150) return fail('Import at most 150 members per file: every row creates an account and sends an email.');
  await db.connect();
  const [units, desigs] = await Promise.all([OrgUnit.find({ status: 'active' }).select('name').lean(), Designation.find({ active: true }).select('name').lean()]);
  const find = <T extends { name: string }>(list: T[], name: string) => list.filter((x) => x.name.toLowerCase() === name.trim().toLowerCase());
  const made: { email: string; password: string | null }[] = []; const problems: string[] = [];
  for (const [i, r] of rows.entries()) {
    const d = memberSchema.safeParse({ name: pick(r, ['name', 'full name']), email: pick(r, ['email']), phone: pick(r, ['phone', 'whatsapp']), city: pick(r, ['city']), province: pick(r, ['province']), institutionName: pick(r, ['institution', 'university']) });
    if (!d.success) { problems.push(`Row ${i + 2}: ${d.error.issues[0]?.message}`); continue; }
    const unitName = pick(r, ['unit', 'team']), desigName = pick(r, ['designation', 'role']);
    const u = unitName ? find(units, unitName) : [], g = desigName ? find(desigs, desigName) : [];
    const note: string[] = [];
    if (unitName && u.length !== 1) note.push(u.length ? `more than one unit is called “${unitName}”` : `no unit called “${unitName}”`);
    if (desigName && g.length !== 1) note.push(`no designation called “${desigName}”`);
    const res = await createMember({ ...d.data, secureHer: yes(pick(r, ['secureher', 'secure her'])), unit: u.length === 1 ? String(u[0]._id) : null, designation: g.length === 1 && u.length === 1 ? String(g[0]._id) : null, sendEmail: true }, auth.user.email);
    if (!res.ok) { problems.push(`Row ${i + 2} (${d.data.email}): ${res.error}`); continue; }
    made.push({ email: d.data.email, password: res.password });
    if (res.warning) note.push(res.warning);
    if (note.length) problems.push(`Row ${i + 2} (${d.data.email}): created as ${res.member.ambassadorId}, but ${note.join('; ')}`);
  }
  await audit(auth.user, 'amb.members.import', 'members', { created: made.length, problems: problems.length });
  const msg = `${made.length} member(s) created.${problems.length ? `\n${problems.slice(0, 25).join('\n')}${problems.length > 25 ? '\n…' : ''}` : ''}${creds(made)}`;
  return made.length ? ok(msg) : fail(msg);
}

export async function updateMember(_p: ActionState, fd: FormData): Promise<ActionState> {
  const auth = await authorize('amb.members'); if (!auth.ok) return fail(auth.error);
  const id = str(fd, 'id', 24); if (!isId(id)) return fail('Invalid member.');
  const parsed = basics(fd); if (!parsed.success) return zodFail(parsed.error);
  const d = parsed.data;
  await db.connect();
  const m = await Member.findById(id).lean();
  if (!m) return fail('Member not found.');
  if (d.email !== m.email) {
    const user = await User.findById(m.user).populate<{ role: { slug: string } }>('role', 'slug').lean();
    if (user?.role?.slug !== 'ambassador') return fail('This member also has a staff account. Change their email from Users.', { email: 'Change it in Users' });
    if (await User.exists({ email: d.email })) return fail('Another account already uses that email.', { email: 'Taken' });
    await User.updateOne({ _id: m.user }, { $set: { email: d.email } });
  }
  await User.updateOne({ _id: m.user }, { $set: { name: d.name } });
  await Member.updateOne({ _id: id }, { $set: { ...d, secureHer: bool(fd, 'secureHer'), educationStatus: str(fd, 'educationStatus', 60), fieldOfStudy: str(fd, 'fieldOfStudy', 120), campus: str(fd, 'campus', 120) } });
  await audit(auth.user, 'amb.member.update', `member:${m.ambassadorId}`);
  return ok('Saved.');
}

export async function changeStatus(_p: ActionState, fd: FormData): Promise<ActionState> {
  const auth = await authorize('amb.members'); if (!auth.ok) return fail(auth.error);
  const id = str(fd, 'id', 24), status = str(fd, 'status', 20), note = str(fd, 'note', 300);
  if (!isId(id) || !MEMBER_STATUSES.some((s) => s[0] === status)) return fail('Choose a status.');
  if (['suspended', 'terminated'].includes(status) && note.length < 5) return fail('Write the reason. It is kept on the member’s record.', { note: 'Required' });
  await db.connect();
  const m = await Member.findById(id).select('ambassadorId status').lean();
  if (!m) return fail('Member not found.');
  await setMemberStatus(id, status, note);
  await MemberNote.create({ member: id, kind: 'note', text: `Status changed: ${m.status} → ${status}${note ? ` — ${note}` : ''}`, by: auth.user.name });
  await audit(auth.user, 'amb.member.status', `member:${m.ambassadorId}`, { from: m.status, to: status });
  return ok('Status updated.');
}

export async function membersBulk(_p: ActionState, fd: FormData): Promise<ActionState> {
  const auth = await authorize('amb.members'); if (!auth.ok) return fail(auth.error);
  const ids = fd.getAll('ids').map(String).filter(isId).slice(0, 200), action = str(fd, 'bulk', 30);
  if (!ids.length) return fail('Select at least one member.');
  await db.connect();
  if (action.startsWith('status:')) {
    const status = action.slice(7);
    if (!MEMBER_STATUSES.some((s) => s[0] === status)) return fail('Unknown status.');
    for (const id of ids) await setMemberStatus(id, status, 'Bulk update');
    await audit(auth.user, 'amb.members.status', 'members', { status, count: ids.length });
    return ok(`${ids.length} member(s) set to ${status.replace('_', ' ')}.`);
  }
  if (action === 'secureher:on' || action === 'secureher:off') {
    await Member.updateMany({ _id: { $in: ids } }, { $set: { secureHer: action.endsWith('on') } });
    return ok(`${ids.length} member(s) updated.`);
  }
  if (action === 'assign') {
    const unit = str(fd, 'unit', 24);
    if (!isId(unit)) return fail('Choose the unit to assign them to (next to the action).');
    const base = await Designation.findOne({ slug: 'ambassador' }).select('_id').lean();
    if (!base) return fail('The base “Ambassador” designation is missing. Run the module seed.');
    let done = 0; const problems: string[] = [];
    for (const id of ids) { const r = await appoint({ member: id, designation: String(base._id), unit, primary: true, actor: auth.user.email }); if (r.ok) done++; else problems.push(r.error); }
    await audit(auth.user, 'amb.members.assign', `unit:${unit}`, { count: done });
    return done ? ok(`${done} member(s) assigned.${problems.length ? `\n${[...new Set(problems)].slice(0, 5).join('\n')}` : ''}`) : fail([...new Set(problems)].slice(0, 5).join('\n'));
  }
  if (action === 'resend') {
    if (ids.length > 40) return fail('Reset at most 40 at a time.');
    const out: { email: string; password: string | null }[] = [];
    for (const m of await Member.find({ _id: { $in: ids } }).select('email').lean()) { const r = await resetMemberPassword(m._id); if (r.ok) out.push({ email: m.email, password: r.password }); }
    await audit(auth.user, 'amb.members.reset_password', 'members', { count: out.length });
    return ok(`${out.length} password(s) reset.${creds(out)}`);
  }
  return fail('Choose what to do with the selected members.');
}

export async function appointAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const auth = await authorize('amb.members'); if (!auth.ok) return fail(auth.error);
  const member = str(fd, 'member', 24), designation = str(fd, 'designation', 24), unit = str(fd, 'unit', 24), start = str(fd, 'startAt', 12);
  if (!isId(member) || !isId(designation) || !isId(unit)) return fail('Choose a designation and a unit.');
  const startAt = start ? new Date(`${start}T00:00:00+05:00`) : new Date();
  if (Number.isNaN(startAt.getTime())) return fail('The start date is not valid.');
  await db.connect();
  const r = await appoint({ member, designation, unit, acting: bool(fd, 'acting'), primary: bool(fd, 'primary'), replace: bool(fd, 'replace'), note: str(fd, 'note', 300), startAt, actor: auth.user.email });
  if (!r.ok) return fail(r.error);
  await audit(auth.user, 'amb.appointment.create', `member:${member}`, { label: r.label });
  return ok(`Appointed: ${r.label}.`);
}
export async function endAppointmentAction(id: string): Promise<ActionState> {
  const auth = await authorize('amb.members'); if (!auth.ok) return fail(auth.error);
  if (!isId(id)) return fail('Invalid appointment.');
  await db.connect();
  if (!(await endAppointment(id, `Ended by ${auth.user.name}`))) return fail('That appointment has already ended.');
  await audit(auth.user, 'amb.appointment.end', `appointment:${id}`);
  return ok('Appointment ended. It stays in their history.');
}
export async function transferMember(_p: ActionState, fd: FormData): Promise<ActionState> {
  const auth = await authorize('amb.members'); if (!auth.ok) return fail(auth.error);
  const member = str(fd, 'member', 24), unit = str(fd, 'unit', 24);
  if (!isId(member) || !isId(unit)) return fail('Choose the unit to move them to.');
  await db.connect();
  const base = await Designation.findOne({ slug: 'ambassador' }).select('_id').lean();
  if (!base) return fail('The base “Ambassador” designation is missing. Run the module seed.');
  const current = await Appointment.find({ member, status: 'active' }).select('_id unit').lean();
  if (current.some((a) => String(a.unit) === unit) && current.length === 1) return fail('They are already in that unit.');
  const r = await appoint({ member, designation: String(base._id), unit, primary: true, actor: auth.user.email, note: 'Transfer' });
  if (!r.ok && !current.some((a) => String(a.unit) === unit)) return fail(r.error);
  for (const a of current) if (String(a.unit) !== unit) await endAppointment(String(a._id), 'Transferred');
  await audit(auth.user, 'amb.member.transfer', `member:${member}`, { unit });
  return ok('Transferred. Their previous positions were ended and kept in history; appoint them to a new role if needed.');
}

export async function addNote(_p: ActionState, fd: FormData): Promise<ActionState> {
  const auth = await authorize('amb.members'); if (!auth.ok) return fail(auth.error);
  const member = str(fd, 'member', 24), kind = str(fd, 'kind', 20), text = str(fd, 'text', 1500);
  if (!isId(member) || !['note', 'warning', 'commendation'].includes(kind)) return fail('Invalid note.');
  if (text.length < 3) return fail('Write the note first.', { text: 'Required' });
  await db.connect();
  await MemberNote.create({ member, kind: kind as 'note', text, by: auth.user.name });
  if (kind === 'warning') await notify([member], 'You have received a formal warning', text, '/portal/profile');
  if (kind === 'commendation') await notify([member], 'You have received a commendation', text, '/portal/achievements');
  await audit(auth.user, `amb.member.${kind}`, `member:${member}`);
  return ok(kind === 'note' ? 'Note added (only staff can see it).' : `${kind === 'warning' ? 'Warning' : 'Commendation'} recorded and the member was notified.`);
}

export async function adjustPoints(_p: ActionState, fd: FormData): Promise<ActionState> {
  const auth = await authorize('amb.review'); if (!auth.ok) return fail(auth.error);
  const member = str(fd, 'member', 24), points = parseInt(str(fd, 'points', 6), 10), reason = str(fd, 'reason', 200);
  if (!isId(member) || !points || Math.abs(points) > 1000) return fail('Enter a number of points between −1000 and 1000.', { points: 'Invalid' });
  if (reason.length < 3) return fail('Give the reason — it shows in the member’s points history.', { reason: 'Required' });
  await db.connect();
  await addPoints(member, points, reason, auth.user.name);
  await audit(auth.user, 'amb.points.adjust', `member:${member}`, { points, reason });
  return ok(`${points > 0 ? '+' : ''}${points} points recorded.`);
}

export async function resetPasswordAction(id: string): Promise<ActionState> {
  const auth = await authorize('amb.members'); if (!auth.ok) return fail(auth.error);
  if (!isId(id)) return fail('Invalid member.');
  const rl = await rateLimit(`amb:reset:${auth.user.id}`, 60, 3600); if (!rl.ok) return fail('Too many resets in the last hour.');
  await db.connect();
  const r = await resetMemberPassword(id);
  if (!r.ok) return fail(r.error);
  await audit(auth.user, 'amb.member.reset_password', `member:${id}`);
  // ConfirmAction shows `error` in an alert: used here so a password that could not be emailed is seen once and never stored
  return r.mailed ? ok('A new temporary password was emailed.') : { ok: false, error: `Email is not set up, so pass this temporary password on yourself (shown only once):\n\n${r.password}` };
}
