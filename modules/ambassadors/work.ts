// =============================================================================
// FILE: modules/ambassadors/work.ts — tasks and reviews, shared by admin + portal
// Callers authorise first. Points are only given when a reviewer approves.
// =============================================================================
import 'server-only';
import type { Types } from 'mongoose';
import { Activity, Member, Proposal, Report, Task, TaskWork, type IEvidence } from './models';
import { ACCESS_STATUSES } from './config';
import { addPoints, notify } from './service';

type Id = string | Types.ObjectId;
const clip = (n: unknown, min: number, max: number) => Math.max(min, Math.min(max, Math.round(Number(n) || 0)));

export type TaskInput = { title: string; description: string; priority: 'low' | 'normal' | 'high'; dueAt: Date | null; points: number; needsEvidence: boolean; unit: string | null };
export async function createTask(d: TaskInput, memberIds: Id[], by: string, byMember: Id | null) {
  const ids = (await Member.find({ _id: { $in: memberIds }, status: { $in: ACCESS_STATUSES } }).select('_id').lean()).map((m) => m._id);
  if (!ids.length) return { ok: false as const, error: 'No active members match that selection.' };
  const task = await Task.create({ ...d, points: clip(d.points, 0, 500), createdBy: by, createdByMember: byMember, assigned: ids.length });
  await TaskWork.insertMany(ids.map((member) => ({ task: task._id, member })));
  await notify(ids, 'New task', `${d.title}${d.dueAt ? ` — due ${d.dueAt.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'Asia/Karachi' })}` : ''}`, `/portal/tasks/${task._id}`);
  return { ok: true as const, id: String(task._id), count: ids.length };
}

/** http(s) links only, max 5; anything else is dropped. */
export function cleanLinks(raw: string): string[] {
  return raw.split(/[\s,]+/).map((l) => l.trim()).filter((l) => /^https?:\/\/[^\s<>"']{4,300}$/i.test(l)).slice(0, 5);
}
/** Only files the member uploaded themselves may be attached. */
export function cleanFiles(raw: unknown, memberId: Id): IEvidence['files'] {
  let list: unknown = [];
  try { list = typeof raw === 'string' && raw ? JSON.parse(raw) : []; } catch { /* ignore */ }
  if (!Array.isArray(list)) return [];
  return list.filter((f): f is { key: string; name: string } => Boolean(f) && typeof f.key === 'string' && f.key.startsWith(`amb/ev/${memberId}/`) && /^[a-z0-9/_.-]{10,120}$/i.test(f.key))
    .slice(0, 5).map((f) => ({ key: f.key, name: String(f.name ?? 'file').slice(0, 80) }));
}

export type Decision = 'approved' | 'changes' | 'rejected';
export type ReviewKind = 'work' | 'activity' | 'proposal' | 'report';
/**
 * One review path for everything. `allowed(memberId)` is the caller's permission check
 * (admins: always; leaders: is this member inside my scope?). Nobody reviews their own work.
 */
export async function reviewItem(d: { kind: ReviewKind; id: string; decision: Decision; feedback: string; points?: number }, reviewer: { name: string; memberId?: string | null }, allowed: (memberId: string) => Promise<boolean>):
  Promise<{ ok: true; message: string } | { ok: false; error: string }> {
  const set = { feedback: d.feedback.slice(0, 1500), reviewedBy: reviewer.name, reviewedAt: new Date() };
  const guard = async (memberId: Id) => (String(memberId) === String(reviewer.memberId ?? '') ? 'You can’t review your own work.' : (await allowed(String(memberId))) ? null : 'This member is outside your area.');
  if (d.decision !== 'approved' && d.feedback.trim().length < 3) return { ok: false, error: 'Say what needs to change so the member knows what to do.' };

  if (d.kind === 'work') {
    const w = await TaskWork.findById(d.id).lean();
    const task = w && (await Task.findById(w.task).lean());
    if (!w || !task) return { ok: false, error: 'Submission not found.' };
    const err = await guard(w.member); if (err) return { ok: false, error: err };
    if (w.status !== 'submitted') return { ok: false, error: 'This submission was already reviewed.' };
    const r = await TaskWork.updateOne({ _id: w._id, status: 'submitted' }, { $set: { ...set, status: d.decision } });
    if (!r.modifiedCount) return { ok: false, error: 'Someone else reviewed this a moment ago.' };
    if (d.decision === 'approved' && task.points) await addPoints(w.member, task.points, `Task: ${task.title}`, reviewer.name);
    await notify([w.member], d.decision === 'approved' ? 'Task approved' : d.decision === 'changes' ? 'Task needs changes' : 'Task not approved', `${task.title}${d.feedback ? ` — ${d.feedback}` : ''}`, `/portal/tasks/${task._id}`);
    return { ok: true, message: d.decision === 'approved' ? `Approved${task.points ? ` · ${task.points} points given` : ''}.` : 'Sent back to the member.' };
  }
  if (d.kind === 'activity') {
    const a = await Activity.findById(d.id).lean();
    if (!a) return { ok: false, error: 'Activity not found.' };
    const err = await guard(a.member); if (err) return { ok: false, error: err };
    if (a.status !== 'pending') return { ok: false, error: 'This activity was already reviewed.' };
    const points = d.decision === 'approved' ? clip(d.points, 0, 100) : 0;
    const r = await Activity.updateOne({ _id: a._id, status: 'pending' }, { $set: { ...set, status: d.decision, points } });
    if (!r.modifiedCount) return { ok: false, error: 'Someone else reviewed this a moment ago.' };
    if (points) await addPoints(a.member, points, `Activity: ${a.title}`, reviewer.name);
    await notify([a.member], d.decision === 'approved' ? 'Activity verified' : d.decision === 'changes' ? 'Activity needs changes' : 'Activity not verified', `${a.title}${d.feedback ? ` — ${d.feedback}` : ''}`, '/portal/activities');
    return { ok: true, message: d.decision === 'approved' ? `Verified${points ? ` · ${points} points given` : ''}.` : 'Sent back to the member.' };
  }
  if (d.kind === 'proposal') {
    const p = await Proposal.findById(d.id).lean();
    if (!p) return { ok: false, error: 'Proposal not found.' };
    const err = await guard(p.member); if (err) return { ok: false, error: err };
    if (p.status !== 'submitted') return { ok: false, error: 'This proposal was already decided.' };
    await Proposal.updateOne({ _id: p._id }, { $set: { ...set, status: d.decision } });
    await notify([p.member], d.decision === 'approved' ? 'Proposal approved' : d.decision === 'changes' ? 'Proposal needs changes' : 'Proposal declined', `${p.title}${d.feedback ? ` — ${d.feedback}` : ''}`, '/portal/proposals');
    return { ok: true, message: d.decision === 'approved' ? 'Proposal approved.' : 'Sent back to the member.' };
  }
  const rep = await Report.findById(d.id).lean();
  if (!rep) return { ok: false, error: 'Report not found.' };
  const mine = String(rep.to ?? '') === String(reviewer.memberId ?? '-');
  if (String(rep.member) === String(reviewer.memberId ?? '')) return { ok: false, error: 'You can’t review your own report.' };
  if (!mine && !(await allowed(String(rep.member)))) return { ok: false, error: 'This report was not sent to you.' };
  if (d.decision === 'rejected') return { ok: false, error: 'Reports are either marked as read or sent back for changes.' };
  await Report.updateOne({ _id: rep._id }, { $set: { ...set, status: d.decision === 'approved' ? 'reviewed' : 'changes' } });
  await notify([rep.member], d.decision === 'approved' ? 'Report read' : 'Report needs changes', `${rep.label}${d.feedback ? ` — ${d.feedback}` : ''}`, '/portal/reports');
  return { ok: true, message: d.decision === 'approved' ? 'Marked as read.' : 'Sent back to the member.' };
}
