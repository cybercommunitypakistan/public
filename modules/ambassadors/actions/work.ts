'use server';
// =============================================================================
// FILE: modules/ambassadors/actions/work.ts — tasks, reviews, awards, announcements, assets (admin side)
// =============================================================================
import { db } from '@/lib/db';
import { authorize } from '@/lib/auth/guard';
import { audit } from '@/lib/audit';
import { deleteFile } from '@/lib/files/store';
import { bool, fail, isId, ok, str } from '@/lib/admin/result';
import type { ActionState } from '@/components/admin/ActionForm';
import { ACCESS_STATUSES, ASSET_CATEGORIES } from '../config';
import { Activity, Announcement, Appointment, Asset, Designation, Member, OrgUnit, Recognition, Task, TaskWork } from '../models';
import { addPoints, getSettings, notify, subtreeIds } from '../service';
import { createTask, reviewItem, type Decision, type ReviewKind } from '../work';
import { issueAwardCertificate } from '../bridge';

const always = async () => true;
const idList = (raw: string) => [...new Set(raw.toUpperCase().split(/[\s,;]+/).map((s) => s.trim()).filter(Boolean))].slice(0, 300);
function parseDue(v: string): Date | null | "bad" {
  if (!v) return null;
  const d = new Date(`${v}T23:59:00+05:00`);
  return Number.isNaN(d.getTime()) ? 'bad' : d;
}

/** Who a task / announcement goes to, from the target fields of the form. */
async function targetMembers(fd: FormData): Promise<{ ids: string[]; unit: string | null; label: string } | { error: string }> {
  const target = str(fd, 'target', 20), unit = str(fd, 'unit', 24);
  const active = { status: { $in: ACCESS_STATUSES } };
  const ids = async (f: object) => (await Member.find({ ...active, ...f }).select('_id').lean()).map((m) => String(m._id));
  if (target === 'all') return { ids: await ids({}), unit: null, label: 'all ambassadors' };
  if (target === 'secureher') return { ids: await ids({ secureHer: true }), unit: null, label: 'SecureHer members' };
  if (target === 'leaders') {
    const leads = await Designation.find({ 'capabilities.0': { $exists: true } }).select('_id').lean();
    return { ids: await ids({ _id: { $in: await Appointment.distinct('member', { status: 'active', designation: { $in: leads.map((l) => l._id) } }) } }), unit: null, label: 'everyone in a leadership role' };
  }
  if (target === 'unit') {
    if (!isId(unit)) return { error: 'Choose the unit.' };
    const u = await OrgUnit.findById(unit).select('name').lean();
    if (!u) return { error: 'That unit no longer exists.' };
    return { ids: await ids({ units: { $in: await subtreeIds([unit]) } }), unit, label: `${u.name} and everything below it` };
  }
  if (target === 'ids') {
    const wanted = idList(str(fd, 'memberIds', 6000));
    if (!wanted.length) return { error: 'Type at least one ambassador ID.' };
    const found = await Member.find({ ...active, ambassadorId: { $in: wanted } }).select('ambassadorId').lean();
    const missing = wanted.filter((w) => !found.some((f) => f.ambassadorId === w));
    if (missing.length) return { error: `Not found or not active: ${missing.slice(0, 10).join(', ')}` };
    return { ids: found.map((f) => String(f._id)), unit: null, label: `${found.length} selected member(s)` };
  }
  return { error: 'Choose who this is for.' };
}

export async function createTaskAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const auth = await authorize('amb.review'); if (!auth.ok) return fail(auth.error);
  const title = str(fd, 'title', 160);
  if (title.length < 3) return fail('Give the task a title.', { title: 'Required' });
  const due = parseDue(str(fd, 'dueAt', 12)); if (due === 'bad') return fail('The due date is not valid.', { dueAt: 'Invalid' });
  await db.connect();
  const t = await targetMembers(fd); if ('error' in t) return fail(t.error);
  const pr = str(fd, 'priority', 10);
  const r = await createTask({ title, description: str(fd, 'description', 4000), priority: pr === 'low' || pr === 'high' ? pr : 'normal', dueAt: due, points: parseInt(str(fd, 'points', 4), 10) || 0, needsEvidence: bool(fd, 'needsEvidence'), unit: t.unit }, t.ids, auth.user.name, null);
  if (!r.ok) return fail(r.error);
  await audit(auth.user, 'amb.task.create', `task:${title}`, { assigned: r.count, target: t.label });
  return ok(`Task sent to ${r.count} member(s) — ${t.label}.`, `/admin/ambassadors/work/tasks/${r.id}`);
}
export async function closeTask(id: string, close: boolean): Promise<ActionState> {
  const auth = await authorize('amb.review'); if (!auth.ok) return fail(auth.error);
  if (!isId(id)) return fail('Invalid task.');
  await db.connect();
  await Task.updateOne({ _id: id }, { $set: { status: close ? 'closed' : 'open' } });
  await audit(auth.user, close ? 'amb.task.close' : 'amb.task.reopen', `task:${id}`);
  return ok(close ? 'Task closed. Nothing more can be submitted.' : 'Task reopened.');
}
export async function deleteTask(id: string): Promise<ActionState> {
  const auth = await authorize('amb.review'); if (!auth.ok) return fail(auth.error);
  if (!isId(id)) return fail('Invalid task.');
  await db.connect();
  if (await TaskWork.exists({ task: id, status: { $ne: 'todo' } })) return fail('Members have already submitted work for this task. Close it instead, so their record is kept.');
  await Promise.all([Task.deleteOne({ _id: id }), TaskWork.deleteMany({ task: id })]);
  await audit(auth.user, 'amb.task.delete', `task:${id}`);
  return ok('Task deleted.');
}

export async function reviewAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const auth = await authorize('amb.review'); if (!auth.ok) return fail(auth.error);
  const kind = str(fd, 'kind', 10) as ReviewKind, id = str(fd, 'id', 24), decision = str(fd, 'decision', 10) as Decision;
  if (!['work', 'activity', 'proposal', 'report'].includes(kind) || !isId(id) || !['approved', 'changes', 'rejected'].includes(decision)) return fail('Invalid review.');
  await db.connect();
  const r = await reviewItem({ kind, id, decision, feedback: str(fd, 'feedback', 1500), points: parseInt(str(fd, 'points', 4), 10) }, { name: auth.user.name }, always);
  if (!r.ok) return fail(r.error);
  await audit(auth.user, `amb.review.${kind}`, `${kind}:${id}`, { decision });
  return ok(r.message);
}
/** Approve many at once from the review queue. `ids` are "kind:id". */
export async function reviewBulk(_p: ActionState, fd: FormData): Promise<ActionState> {
  const auth = await authorize('amb.review'); if (!auth.ok) return fail(auth.error);
  if (str(fd, 'bulk', 20) !== 'approve') return fail('Choose “Approve”.');
  const items = fd.getAll('ids').map(String).map((v) => v.split(':')).filter((p) => ['work', 'activity'].includes(p[0]) && isId(p[1])).slice(0, 100);
  if (!items.length) return fail('Select at least one item.');
  await db.connect();
  const points = (await getSettings()).activityPoints;
  let done = 0; const problems = new Set<string>();
  for (const [kind, id] of items) { const r = await reviewItem({ kind: kind as ReviewKind, id, decision: 'approved', feedback: '', points }, { name: auth.user.name }, always); if (r.ok) done++; else problems.add(r.error); }
  await audit(auth.user, 'amb.review.bulk', 'review', { approved: done });
  return done ? ok(`${done} approved.${problems.size ? `\n${[...problems].join('\n')}` : ''}`) : fail([...problems].join('\n'));
}
export async function decideExtension(id: string, grant: boolean): Promise<ActionState> {
  const auth = await authorize('amb.review'); if (!auth.ok) return fail(auth.error);
  if (!isId(id)) return fail('Invalid request.');
  await db.connect();
  const w = await TaskWork.findOneAndUpdate({ _id: id, 'extension.status': 'asked' }, { $set: { 'extension.status': grant ? 'granted' : 'declined' } }).lean();
  if (!w) return fail('That request was already answered.');
  await notify([w.member], grant ? 'Extension granted' : 'Extension declined', grant && w.extension.until ? `New deadline: ${w.extension.until.toLocaleDateString('en-GB', { timeZone: 'Asia/Karachi' })}` : '', `/portal/tasks/${w.task}`);
  return ok(grant ? 'Extension granted.' : 'Extension declined.');
}

// ---------- awards ---------------------------------------------------------------------
export async function giveAward(_p: ActionState, fd: FormData): Promise<ActionState> {
  const auth = await authorize('amb.review'); if (!auth.ok) return fail(auth.error);
  const award = str(fd, 'award', 120), period = str(fd, 'period', 60), note = str(fd, 'note', 600), unit = str(fd, 'unit', 24), template = str(fd, 'template', 24);
  const points = Math.max(0, Math.min(1000, parseInt(str(fd, 'points', 5), 10) || 0));
  if (award.length < 3) return fail('Choose the award.', { award: 'Required' });
  await db.connect();
  const wanted = idList(str(fd, 'memberIds', 6000));
  if (!wanted.length && !isId(unit)) return fail('Type the ambassador ID(s) of the winner(s), or choose a team for a team award.', { memberIds: 'Required' });
  const members = await Member.find({ ambassadorId: { $in: wanted } }).select('name email ambassadorId').lean();
  const missing = wanted.filter((w) => !members.some((m) => m.ambassadorId === w));
  if (missing.length) return fail(`No ambassador with ID: ${missing.slice(0, 10).join(', ')}`, { memberIds: 'Not found' });
  if (template && !isId(template)) return fail('Choose a certificate template from the list.');
  if (template) { const c = await authorize('certificates.issue'); if (!c.ok) return fail('Issuing a certificate with the award needs the “issue certificates” permission.'); }

  const notes: string[] = [];
  if (!members.length && isId(unit)) {
    const u = await OrgUnit.findById(unit).select('name').lean(); if (!u) return fail('That team no longer exists.');
    await Recognition.create({ unit, award, period, note, points: 0, by: auth.user.name });
    const team = await Member.find({ units: unit, status: { $in: ACCESS_STATUSES } }).select('_id').lean();
    await notify(team.map((t) => t._id), `${award}${period ? ` — ${period}` : ''}`, `Your team, ${u.name}, received this award.`, '/portal/achievements');
    await audit(auth.user, 'amb.award.give', `unit:${u.name}`, { award });
    return ok(`${award} recorded for ${u.name}. ${team.length} member(s) notified.`);
  }
  for (const m of members) {
    let certId = '';
    if (template) {
      const title = (await Appointment.findOne({ member: m._id, status: 'active' }).sort({ primary: -1 }).populate<{ designation: { name: string } }>('designation', 'name').lean())?.designation?.name ?? 'Ambassador';
      const r = await issueAwardCertificate(template, { name: m.name, email: m.email, ambassadorId: m.ambassadorId, designation: title, title: award, event: period, memberRef: String(m._id) }, auth.user.email, bool(fd, 'sendEmail'));
      if (r.ok) { certId = r.certId; notes.push(...r.warnings.map((w) => `${m.name}: ${w}`)); } else notes.push(`${m.name}: award recorded, but the certificate failed — ${r.error}`);
    }
    await Recognition.create({ member: m._id, unit: isId(unit) ? unit : null, award, period, note, points, certId, by: auth.user.name });
    if (points) await addPoints(m._id, points, `Award: ${award}${period ? ` (${period})` : ''}`, auth.user.name);
    await notify([m._id], `You received: ${award}`, `${period ? `${period}. ` : ''}${note}`.trim(), '/portal/achievements');
  }
  await audit(auth.user, 'amb.award.give', 'members', { award, count: members.length });
  return ok(`${award} given to ${members.length} member(s).${notes.length ? `\n${notes.join('\n')}` : ''}`);
}
export async function deleteAward(id: string): Promise<ActionState> {
  const auth = await authorize('amb.review'); if (!auth.ok) return fail(auth.error);
  if (!isId(id)) return fail('Invalid award.');
  await db.connect();
  const r = await Recognition.findByIdAndDelete(id).lean();
  if (r?.member && r.points) await addPoints(r.member, -r.points, `Award withdrawn: ${r.award}`, auth.user.name);
  await audit(auth.user, 'amb.award.delete', `award:${r?.award ?? id}`);
  return ok(`Award withdrawn.${r?.certId ? ` Its certificate (${r.certId}) is still valid — revoke it under Certificates if needed.` : ''}`);
}

// ---------- announcements + assets -----------------------------------------------------
export async function saveAnnouncement(_p: ActionState, fd: FormData): Promise<ActionState> {
  const auth = await authorize('amb.review'); if (!auth.ok) return fail(auth.error);
  const title = str(fd, 'title', 160), body = str(fd, 'body', 5000), target = str(fd, 'target', 20), unit = str(fd, 'unit', 24);
  if (title.length < 3 || body.length < 3) return fail('Write a title and a message.', { title: title.length < 3 ? 'Required' : '', body: body.length < 3 ? 'Required' : '' });
  if (target === 'unit' && !isId(unit)) return fail('Choose the unit.');
  await db.connect();
  const units = target === 'unit' ? [unit] : [];
  await Announcement.create({ title, body, units, secureHerOnly: target === 'secureher', leadersOnly: target === 'leaders', pinned: bool(fd, 'pinned'), author: auth.user.name });
  const t = await targetMembers(fd);
  if (!('error' in t)) await notify(t.ids, `Announcement: ${title}`, body.slice(0, 200), '/portal/announcements');
  await audit(auth.user, 'amb.announcement.create', `announcement:${title}`);
  return ok(`Posted${'error' in t ? '' : ` to ${t.ids.length} member(s) — ${t.label}`}.`);
}
export async function deleteAnnouncement(id: string): Promise<ActionState> {
  const auth = await authorize('amb.review'); if (!auth.ok) return fail(auth.error);
  if (!isId(id)) return fail('Invalid announcement.');
  await db.connect();
  await Announcement.deleteOne({ _id: id });
  await audit(auth.user, 'amb.announcement.delete', `announcement:${id}`);
  return ok('Removed.');
}
export async function saveAsset(_p: ActionState, fd: FormData): Promise<ActionState> {
  const auth = await authorize('amb.review'); if (!auth.ok) return fail(auth.error);
  const id = str(fd, 'id', 24), title = str(fd, 'title', 160), url = str(fd, 'url', 500), fileKey = str(fd, 'fileKey', 120), audience = str(fd, 'audience', 12);
  if (title.length < 2) return fail('Give the asset a title.', { title: 'Required' });
  if (url && !/^https:\/\/[^\s<>"']+$/i.test(url)) return fail('The link must start with https://', { url: 'Invalid link' });
  if (fileKey && !/^amb\/asset\/[a-z0-9]{16,40}\.(pdf|png|jpg|webp)$/.test(fileKey)) return fail('The uploaded file is not valid. Upload it again.');
  if (!url && !fileKey && !isId(id)) return fail('Add a link or upload a file.', { url: 'Link or file needed' });
  const d = { title, description: str(fd, 'description', 600), category: ASSET_CATEGORIES.includes(str(fd, 'category')) ? str(fd, 'category') : 'Other', url, audience: (['leaders', 'secureher'].includes(audience) ? audience : 'all') as 'all',
    ...(fileKey ? { fileKey, fileName: str(fd, 'fileName', 160) } : {}) };
  await db.connect();
  if (isId(id)) {
    const before = await Asset.findByIdAndUpdate(id, { $set: d }).lean();
    if (!before) return fail('Asset not found.');
    if (fileKey && before.fileKey && before.fileKey !== fileKey) await deleteFile(before.fileKey);
  } else await Asset.create(d);
  await audit(auth.user, isId(id) ? 'amb.asset.update' : 'amb.asset.create', `asset:${title}`);
  return ok(isId(id) ? 'Saved.' : 'Asset added. Members see it in the portal straight away.');
}
export async function deleteAsset(id: string): Promise<ActionState> {
  const auth = await authorize('amb.review'); if (!auth.ok) return fail(auth.error);
  if (!isId(id)) return fail('Invalid asset.');
  await db.connect();
  const a = await Asset.findByIdAndDelete(id).lean();
  if (a?.fileKey) await deleteFile(a.fileKey);
  await audit(auth.user, 'amb.asset.delete', `asset:${a?.title ?? id}`);
  return ok('Removed.');
}
export async function deleteActivity(id: string): Promise<ActionState> {
  const auth = await authorize('amb.review'); if (!auth.ok) return fail(auth.error);
  if (!isId(id)) return fail('Invalid activity.');
  await db.connect();
  const a = await Activity.findByIdAndDelete(id).lean();
  if (a?.points) await addPoints(a.member, -a.points, `Activity removed: ${a.title}`, auth.user.name);
  await audit(auth.user, 'amb.activity.delete', `activity:${a?.title ?? id}`);
  return ok('Activity removed.');
}
