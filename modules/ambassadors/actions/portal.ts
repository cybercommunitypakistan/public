'use server';
// =============================================================================
// FILE: modules/ambassadors/actions/portal.ts — everything an ambassador can do in the portal
// Every action re-checks the session, the onboarding gate and (for leadership
// actions) the capability AND that the person acted on is inside the caller's area.
// Ids coming from the browser are never trusted on their own.
// =============================================================================
import { z } from 'zod';
import { db } from '@/lib/db';
import { User } from '@/lib/models';
import { hashPassword, passwordProblem, verifyPassword } from '@/lib/auth/password';
import { createSession, revokeUserSessions } from '@/lib/auth/session';
import { audit } from '@/lib/audit';
import { rateLimit } from '@/lib/security/rateLimit';
import { bool, fail, isId, ok, str, zodFail } from '@/lib/admin/result';
import type { ActionState } from '@/components/admin/ActionForm';
import { ACCESS_STATUSES, ACTIVITY_TYPES, CYBER_LEVELS, DOMAINS, EDU_STATUSES, PROPOSAL_TYPES, PROVINCES } from '../config';
import { Activity, Announcement, Member, MemberNote, Notification, Proposal, Report, Task, TaskWork } from '../models';
import { authMe, getMe, inScope, scopeFilter, scopeUnits } from '../access';
import { managerOf, notify, subtreeIds } from '../service';
import { cleanFiles, cleanLinks, createTask, reviewItem, type Decision, type ReviewKind } from '../work';

const busy = 'You are doing that too often. Wait a few minutes and try again.';

// ---------- first sign-in --------------------------------------------------------------
export async function setPassword(_p: ActionState, fd: FormData): Promise<ActionState> {
  const r = await getMe(); if (!r.me) return fail('Your session has expired. Sign in again.');
  const { user } = r.me;
  const rl = await rateLimit(`amb:pw:${user.id}`, 8, 900); if (!rl.ok) return fail(busy);
  const current = String(fd.get('current') ?? ''), next = String(fd.get('password') ?? ''), again = String(fd.get('again') ?? '');
  if (next !== again) return fail('The two new passwords are not the same.', { again: 'Does not match' });
  const problem = passwordProblem(next, user.email); if (problem) return fail(problem, { password: problem });
  const row = await User.findById(user.id).select('+passwordHash').lean();
  if (!row || !(await verifyPassword(current, row.passwordHash))) return fail(user.mustChangePassword ? 'The temporary password is not correct. Copy it exactly from the email.' : 'Your current password is not correct.', { current: 'Incorrect' });
  if (current === next) return fail('Choose a password that is different from the temporary one.', { password: 'Must be different' });
  await User.updateOne({ _id: user.id }, { $set: { passwordHash: await hashPassword(next), passwordChangedAt: new Date(), mustChangePassword: false } });
  await revokeUserSessions(user.id);          // every old session dies, including this one…
  await new Promise((res) => setTimeout(res, 5));
  await createSession(user.id);               // …and a fresh one is issued for this browser
  await audit(user, 'portal.password.change', `user:${user.id}`);
  return ok('Password changed.', user.mustChangePassword ? '/portal/welcome' : '/portal/profile');
}

const profileSchema = z.object({
  name: z.string().trim().min(2, 'Enter your full name').max(80), phone: z.string().trim().regex(/^\+?[0-9 ()-]{7,20}$/, 'Enter your WhatsApp number with country code, e.g. +92 300 1234567'),
  gender: z.enum(['Female', 'Male', 'Prefer not to say']), city: z.string().trim().min(2, 'Enter your city').max(80), province: z.string().trim().max(60), country: z.string().trim().min(2).max(60),
  institutionName: z.string().trim().min(2, 'Enter your institution or organisation').max(160), campus: z.string().trim().max(120), educationStatus: z.string().trim().min(2, 'Choose one').max(60), fieldOfStudy: z.string().trim().max(120),
  linkedin: z.string().trim().max(200).refine((v) => !v || /^https:\/\/([a-z]+\.)?linkedin\.com\/[^\s<>"']+$/i.test(v), 'Paste the full link, starting with https://linkedin.com/'),
  level: z.string().trim().max(40), domain: z.string().trim().max(60), interests: z.string().trim().max(600), bio: z.string().trim().max(600),
});
export async function saveProfile(_p: ActionState, fd: FormData): Promise<ActionState> {
  const r = await getMe(); if (!r.me) return fail('Your session has expired. Sign in again.');
  if (r.me.user.mustChangePassword) return fail('Choose your own password first.');
  const { member, user } = r.me;
  const rl = await rateLimit(`amb:profile:${user.id}`, 30, 900); if (!rl.ok) return fail(busy);
  const parsed = profileSchema.safeParse(Object.fromEntries(['name', 'phone', 'gender', 'city', 'province', 'country', 'institutionName', 'campus', 'educationStatus', 'fieldOfStudy', 'linkedin', 'level', 'domain', 'interests', 'bio'].map((k) => [k, str(fd, k, 700)])));
  if (!parsed.success) return zodFail(parsed.error);
  const d = parsed.data;
  if (d.province && !PROVINCES.includes(d.province)) d.province = '';
  if (!EDU_STATUSES.includes(d.educationStatus)) return fail('Choose your education or professional status.', { educationStatus: 'Choose one' });
  if (d.level && !CYBER_LEVELS.includes(d.level)) d.level = '';
  if (d.domain && !DOMAINS.includes(d.domain)) d.domain = '';
  const fresh = await Member.findById(member._id).select('photoKey profileCompletedAt').lean();
  if (!fresh?.photoKey) return fail('Add your profile photo first — it is required.');
  const skills = [...new Set(str(fd, 'skills', 400).split(',').map((s) => s.trim().slice(0, 30)).filter(Boolean))].slice(0, 12);
  // SecureHer is the women's wing: members can leave it themselves, joining needs gender = Female
  const secureHer = bool(fd, 'secureHer') && d.gender === 'Female';
  await Member.updateOne({ _id: member._id }, { $set: { ...d, skills, secureHer, profileCompletedAt: fresh.profileCompletedAt ?? new Date(), ...(member.status === 'onboarding' ? { status: 'active' } : {}) } });
  await User.updateOne({ _id: user.id }, { $set: { name: d.name } });
  const first = !fresh.profileCompletedAt;
  if (first) { const boss = await managerOf(member); if (boss) await notify([boss._id], 'New member joined your team', `${d.name} (${member.ambassadorId}) completed their profile.`, `/portal/team/${member._id}`); }
  return ok(first ? 'Welcome aboard.' : 'Profile saved.', first ? '/portal' : undefined);
}

// ---------- own work -------------------------------------------------------------------
export async function submitWork(_p: ActionState, fd: FormData): Promise<ActionState> {
  const a = await authMe(); if (!a.ok) return fail(a.error);
  const id = str(fd, 'id', 24); if (!isId(id)) return fail('Invalid task.');
  const rl = await rateLimit(`amb:work:${a.me.user.id}`, 40, 900); if (!rl.ok) return fail(busy);
  const w = await TaskWork.findOne({ _id: id, member: a.me.member._id }).lean();
  const task = w && (await Task.findById(w.task).lean());
  if (!w || !task) return fail('That task is not assigned to you.');
  if (task.status !== 'open') return fail('This task is closed.');
  if (!['todo', 'changes'].includes(w.status)) return fail(w.status === 'submitted' ? 'You already submitted this. Wait for the review.' : 'This task is already finished.');
  const note = str(fd, 'note', 3000), links = cleanLinks(str(fd, 'links', 2000)), files = cleanFiles(fd.get('files'), a.me.member._id);
  if (note.length < 10) return fail('Describe what you did (at least a sentence).', { note: 'Too short' });
  if (task.needsEvidence && !links.length && !files.length) return fail('This task needs proof: add a link or upload a photo / PDF.', { links: 'Evidence required' });
  await TaskWork.updateOne({ _id: w._id }, { $set: { status: 'submitted', submittedAt: new Date(), note, links, files, feedback: '' } });
  const reviewer = task.createdByMember ?? (await managerOf(a.me.member))?._id;
  if (reviewer && String(reviewer) !== String(a.me.member._id)) await notify([reviewer], 'Task submitted for review', `${a.me.member.name}: ${task.title}`, '/portal/review');
  return ok('Submitted for review.');
}
export async function askExtension(_p: ActionState, fd: FormData): Promise<ActionState> {
  const a = await authMe(); if (!a.ok) return fail(a.error);
  const id = str(fd, 'id', 24), reason = str(fd, 'reason', 500), until = new Date(`${str(fd, 'until', 12)}T23:59:00+05:00`);
  if (!isId(id)) return fail('Invalid task.');
  if (reason.length < 10) return fail('Explain why you need more time.', { reason: 'Too short' });
  if (Number.isNaN(until.getTime()) || until.getTime() < Date.now() || until.getTime() > Date.now() + 60 * 864e5) return fail('Choose a new date within the next 60 days.', { until: 'Invalid date' });
  const w = await TaskWork.findOneAndUpdate({ _id: id, member: a.me.member._id, status: { $in: ['todo', 'changes'] }, 'extension.status': { $ne: 'asked' } }, { $set: { extension: { reason, until, status: 'asked' } } }).lean();
  if (!w) return fail('You already have a request waiting, or this task can’t be extended.');
  const task = await Task.findById(w.task).select('title createdByMember').lean();
  const reviewer = task?.createdByMember ?? (await managerOf(a.me.member))?._id;
  if (reviewer) await notify([reviewer], 'Extension requested', `${a.me.member.name}: ${task?.title}`, '/portal/review');
  return ok('Request sent.');
}

export async function logActivity(_p: ActionState, fd: FormData): Promise<ActionState> {
  const a = await authMe(); if (!a.ok) return fail(a.error);
  const rl = await rateLimit(`amb:activity:${a.me.user.id}`, 20, 3600); if (!rl.ok) return fail(busy);
  const title = str(fd, 'title', 160), type = str(fd, 'type', 60), note = str(fd, 'note', 3000), date = new Date(`${str(fd, 'date', 12)}T12:00:00+05:00`);
  if (title.length < 3) return fail('Give the activity a title.', { title: 'Required' });
  if (!ACTIVITY_TYPES.includes(type)) return fail('Choose the type of activity.', { type: 'Choose one' });
  if (Number.isNaN(date.getTime()) || date.getTime() > Date.now() + 864e5 || date.getTime() < Date.now() - 180 * 864e5) return fail('Choose the date it happened (within the last 6 months).', { date: 'Invalid date' });
  if (note.length < 20) return fail('Describe what happened and what your part was (a few sentences).', { note: 'Too short' });
  const links = cleanLinks(str(fd, 'links', 2000)), files = cleanFiles(fd.get('files'), a.me.member._id);
  if (!links.length && !files.length) return fail('Add proof: a link (post, photos, sheet) or upload a photo / PDF. Activities without proof can’t be verified.', { links: 'Evidence required' });
  const editing = str(fd, 'id', 24);
  const d = { type, title, date, note, links, files, reach: Math.max(0, Math.min(1_000_000, parseInt(str(fd, 'reach', 8), 10) || 0)), status: 'pending' as const, feedback: '' };
  if (isId(editing)) {
    const r = await Activity.updateOne({ _id: editing, member: a.me.member._id, status: 'changes' }, { $set: d });
    if (!r.matchedCount) return fail('Only activities that were sent back can be edited.');
  } else await Activity.create({ ...d, member: a.me.member._id, unit: a.me.member.primaryUnit });
  const boss = await managerOf(a.me.member);
  if (boss) await notify([boss._id], 'Activity waiting for verification', `${a.me.member.name}: ${title}`, '/portal/review');
  return ok('Sent for verification. Points are added once it is verified.');
}

export async function submitReport(_p: ActionState, fd: FormData): Promise<ActionState> {
  const a = await authMe(); if (!a.ok) return fail(a.error);
  const rl = await rateLimit(`amb:report:${a.me.user.id}`, 10, 3600); if (!rl.ok) return fail(busy);
  const period = str(fd, 'period', 10), label = str(fd, 'label', 80), summary = str(fd, 'summary', 4000), editing = str(fd, 'id', 24);
  if (!['weekly', 'monthly', 'event', 'other'].includes(period)) return fail('Choose the kind of report.');
  if (label.length < 3) return fail('Say which period or event this report covers, e.g. “November 2026”.', { label: 'Required' });
  if (summary.length < 30) return fail('Write a summary of the period (a few sentences).', { summary: 'Too short' });
  const n = (k: string) => Math.max(0, Math.min(1_000_000, parseInt(str(fd, k, 8), 10) || 0));
  const boss = await managerOf(a.me.member);
  const d = { period: period as 'monthly', label, summary, highlights: str(fd, 'highlights', 3000), challenges: str(fd, 'challenges', 3000), next: str(fd, 'next', 3000),
    metrics: { events: n('events'), reached: n('reached'), recruited: n('recruited') }, status: 'submitted' as const, feedback: '', to: boss?._id ?? null };
  if (isId(editing)) {
    const r = await Report.updateOne({ _id: editing, member: a.me.member._id, status: 'changes' }, { $set: d });
    if (!r.matchedCount) return fail('Only reports that were sent back can be edited.');
  } else await Report.create({ ...d, member: a.me.member._id, unit: a.me.member.primaryUnit });
  if (boss) await notify([boss._id], 'New report', `${a.me.member.name}: ${label}`, '/portal/review');
  return ok(boss ? `Report sent to ${boss.name}.` : 'Report sent to the programme team (your unit has no lead yet).');
}

export async function submitProposal(_p: ActionState, fd: FormData): Promise<ActionState> {
  const a = await authMe(); if (!a.ok) return fail(a.error);
  const rl = await rateLimit(`amb:proposal:${a.me.user.id}`, 10, 3600); if (!rl.ok) return fail(busy);
  const title = str(fd, 'title', 160), kind = str(fd, 'kind', 40), description = str(fd, 'description', 5000), editing = str(fd, 'id', 24);
  if (title.length < 3) return fail('Give your proposal a title.', { title: 'Required' });
  if (!PROPOSAL_TYPES.includes(kind)) return fail('Choose the kind of proposal.', { kind: 'Choose one' });
  if (description.length < 40) return fail('Describe the idea: what, for whom, where and how.', { description: 'Too short' });
  const d = { title, kind, description, objectives: str(fd, 'objectives', 2000), proposedDate: str(fd, 'proposedDate', 60), budget: str(fd, 'budget', 200), needs: str(fd, 'needs', 2000), status: 'submitted' as const, feedback: '' };
  if (isId(editing)) {
    const r = await Proposal.updateOne({ _id: editing, member: a.me.member._id, status: 'changes' }, { $set: d });
    if (!r.matchedCount) return fail('Only proposals that were sent back can be edited.');
  } else await Proposal.create({ ...d, member: a.me.member._id, unit: a.me.member.primaryUnit });
  const boss = await managerOf(a.me.member);
  if (boss) await notify([boss._id], 'New proposal', `${a.me.member.name}: ${title}`, '/portal/review');
  return ok('Proposal submitted.');
}

export async function markAllRead(): Promise<ActionState> {
  const a = await authMe(); if (!a.ok) return fail(a.error);
  await Notification.updateMany({ member: a.me.member._id, readAt: null }, { $set: { readAt: new Date() } });
  return ok('');
}

// ---------- leadership -----------------------------------------------------------------
export async function leaderTask(_p: ActionState, fd: FormData): Promise<ActionState> {
  const a = await authMe('task.assign'); if (!a.ok) return fail(a.error);
  const rl = await rateLimit(`amb:task:${a.me.user.id}`, 20, 3600); if (!rl.ok) return fail(busy);
  const title = str(fd, 'title', 160), unit = str(fd, 'unit', 24), dueRaw = str(fd, 'dueAt', 12);
  if (title.length < 3) return fail('Give the task a title.', { title: 'Required' });
  const dueAt = dueRaw ? new Date(`${dueRaw}T23:59:00+05:00`) : null;
  if (dueAt && (Number.isNaN(dueAt.getTime()) || dueAt.getTime() < Date.now() - 864e5)) return fail('The due date is in the past.', { dueAt: 'Invalid' });
  await db.connect();
  const scope = await scopeFilter('task.assign');
  let filter: Record<string, unknown>;
  const picked = fd.getAll('members').map(String).filter(isId).slice(0, 300);
  if (picked.length) filter = { $and: [scope, { _id: { $in: picked } }] };
  else if (isId(unit)) {
    const s = await scopeUnits('task.assign');
    if (![...s.all, ...s.secureHer].includes(unit)) return fail('That unit is outside your area.');
    filter = { $and: [scope, { units: { $in: await subtreeIds([unit]) } }] };
  } else return fail('Choose a team, or tick the members this task is for.');
  const ids = (await Member.find({ ...filter, status: { $in: ACCESS_STATUSES } }).select('_id').lean()).map((m) => m._id);
  const pr = str(fd, 'priority', 10);
  // leaders can attach at most 50 points to a task; larger rewards go through the programme team
  const r = await createTask({ title, description: str(fd, 'description', 4000), priority: pr === 'low' || pr === 'high' ? pr : 'normal', dueAt, points: Math.min(50, parseInt(str(fd, 'points', 4), 10) || 0), needsEvidence: bool(fd, 'needsEvidence'), unit: isId(unit) ? unit : null },
    ids, a.me.member.name, a.me.member._id);
  if (!r.ok) return fail(r.error);
  await audit(a.me.user, 'portal.task.create', `task:${title}`, { assigned: r.count });
  return ok(`Task sent to ${r.count} member(s).`, `/portal/tasks/${r.id}`);
}

export async function leaderReview(_p: ActionState, fd: FormData): Promise<ActionState> {
  const kind = str(fd, 'kind', 10) as ReviewKind, id = str(fd, 'id', 24), decision = str(fd, 'decision', 10) as Decision;
  if (!['work', 'activity', 'proposal', 'report'].includes(kind) || !isId(id) || !['approved', 'changes', 'rejected'].includes(decision)) return fail('Invalid review.');
  const cap = kind === 'proposal' ? 'proposal.review' : kind === 'report' ? 'report.review' : 'work.review';
  const a = await authMe(cap); if (!a.ok) return fail(a.error);
  const rl = await rateLimit(`amb:review:${a.me.user.id}`, 200, 3600); if (!rl.ok) return fail(busy);
  const r = await reviewItem({ kind, id, decision, feedback: str(fd, 'feedback', 1500), points: Math.min(30, parseInt(str(fd, 'points', 4), 10) || 0) }, { name: a.me.member.name, memberId: String(a.me.member._id) }, (m) => inScope(cap, m));
  if (!r.ok) return fail(r.error);
  await audit(a.me.user, `portal.review.${kind}`, `${kind}:${id}`, { decision });
  return ok(r.message);
}
export async function escalateReport(id: string): Promise<ActionState> {
  const a = await authMe('report.review'); if (!a.ok) return fail(a.error);
  if (!isId(id)) return fail('Invalid report.');
  const rep = await Report.findById(id).lean();
  if (!rep || !(String(rep.to ?? '') === String(a.me.member._id) || (await inScope('report.review', rep.member)))) return fail('This report was not sent to you.');
  const up = await managerOf(a.me.member);
  if (!up) return fail('There is nobody above you in the structure. The programme team already sees every report.');
  await Report.updateOne({ _id: id }, { $set: { to: up._id, escalated: true, status: 'submitted' } });
  await notify([up._id], 'Report escalated to you', `${a.me.member.name} forwarded: ${rep.label}`, '/portal/review');
  return ok(`Forwarded to ${up.name}.`);
}
export async function leaderExtension(id: string, grant: boolean): Promise<ActionState> {
  const a = await authMe('task.assign'); if (!a.ok) return fail(a.error);
  if (!isId(id)) return fail('Invalid request.');
  const w = await TaskWork.findOne({ _id: id, 'extension.status': 'asked' }).lean();
  if (!w || !(await inScope('task.assign', w.member))) return fail('That request is not in your area, or was already answered.');
  await TaskWork.updateOne({ _id: id }, { $set: { 'extension.status': grant ? 'granted' : 'declined' } });
  await notify([w.member], grant ? 'Extension granted' : 'Extension declined', '', `/portal/tasks/${w.task}`);
  return ok(grant ? 'Extension granted.' : 'Extension declined.');
}

export async function leaderAnnounce(_p: ActionState, fd: FormData): Promise<ActionState> {
  const a = await authMe('announce'); if (!a.ok) return fail(a.error);
  const rl = await rateLimit(`amb:announce:${a.me.user.id}`, 10, 3600); if (!rl.ok) return fail(busy);
  const title = str(fd, 'title', 160), body = str(fd, 'body', 3000), unit = str(fd, 'unit', 24);
  if (title.length < 3 || body.length < 3) return fail('Write a title and a message.');
  const s = await scopeUnits('announce');
  if (!isId(unit) || ![...s.all, ...s.secureHer].includes(unit)) return fail('Choose one of your own units.');
  const shOnly = !s.all.includes(unit);
  await Announcement.create({ title, body, units: [unit], secureHerOnly: shOnly, author: `${a.me.member.name} · ${a.me.title}` });
  const ids = (await Member.find({ units: { $in: await subtreeIds([unit]) }, status: { $in: ACCESS_STATUSES }, _id: { $ne: a.me.member._id }, ...(shOnly ? { secureHer: true } : {}) }).select('_id').lean()).map((m) => m._id);
  await notify(ids, `Announcement: ${title}`, body.slice(0, 200), '/portal/announcements');
  await audit(a.me.user, 'portal.announcement.create', `announcement:${title}`, { unit, reached: ids.length });
  return ok(`Posted to ${ids.length} member(s).`);
}

export async function recommend(_p: ActionState, fd: FormData): Promise<ActionState> {
  const a = await authMe('recommend'); if (!a.ok) return fail(a.error);
  const rl = await rateLimit(`amb:recommend:${a.me.user.id}`, 20, 3600); if (!rl.ok) return fail(busy);
  const member = str(fd, 'member', 24), text = str(fd, 'text', 1500);
  if (!isId(member) || !(await inScope('recommend', member))) return fail('That member is outside your area.');
  if (text.length < 20) return fail('Explain what they did and what you recommend them for.', { text: 'Too short' });
  await MemberNote.create({ member, kind: 'recommendation', text, by: `${a.me.member.name} (${a.me.member.ambassadorId}) · ${a.me.title}` });
  await audit(a.me.user, 'portal.recommend', `member:${member}`);
  return ok('Recommendation sent to the programme team. Promotions and awards are decided by them.');
}
