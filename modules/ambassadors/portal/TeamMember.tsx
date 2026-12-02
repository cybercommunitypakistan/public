// FILE: modules/ambassadors/portal/TeamMember.tsx — a leader's view of one member in their area
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Card, Field, PageHeader, fmtDate, inputCls } from '@/components/admin/ui';
import { Avatar, DefList, Stat } from '@/components/admin/kit';
import ActionForm, { FieldError, SubmitButton } from '@/components/admin/ActionForm';
import { isId } from '@/lib/admin/result';
import { MEMBER_STATUSES } from '../config';
import { inScope, requireMe } from '../access';
import { Activity, Appointment, Member, Report, TaskWork } from '../models';
import { leaderTask, recommend } from '../actions/portal';
import { ReviewBadge, SecureHerTag, StatusBadge, photoUrl } from '../components/ui';

export const metadata = { title: 'Team member' };

export default async function TeamMember({ params }: { params: Promise<{ id: string }> }) {
  const me = await requireMe();
  const { id } = await params;
  // outside my area = "not found": the page never confirms that such a member exists
  if (!isId(id) || !me.caps.has('team.view') || !(await inScope('team.view', id))) notFound();
  const m = await Member.findById(id).lean();
  if (!m) notFound();
  const [appts, work, acts, reports] = await Promise.all([
    Appointment.find({ member: id, status: 'active' }).populate<{ designation: { name: string } | null }>('designation', 'name').populate<{ unit: { name: string } | null }>('unit', 'name').lean(),
    TaskWork.find({ member: id }).sort({ updatedAt: -1 }).limit(8).populate<{ task: { _id: unknown; title: string } | null }>('task', 'title').lean(),
    Activity.find({ member: id }).sort({ date: -1 }).limit(8).lean(), Report.find({ member: id }).sort({ createdAt: -1 }).limit(4).select('label status createdAt').lean(),
  ]);
  const [done, open, verified] = await Promise.all([TaskWork.countDocuments({ member: id, status: 'approved' }), TaskWork.countDocuments({ member: id, status: { $in: ['todo', 'changes'] } }), Activity.countDocuments({ member: id, status: 'approved' })]);
  const canAssign = me.caps.has('task.assign') && (await inScope('task.assign', id)), canRecommend = me.caps.has('recommend') && (await inScope('recommend', id));
  return (
    <>
      <PageHeader eyebrow={<Link href="/portal/team" className="hover:underline">← Team</Link>} title={m.name} description={`${m.ambassadorId} · ${appts.map((a) => `${a.designation?.name}, ${a.unit?.name}`).join(' · ') || 'not assigned'}`}
        actions={<><StatusBadge list={MEMBER_STATUSES} value={m.status} />{m.secureHer && <SecureHerTag />}</>} />
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4"><Stat label="Points" value={m.points} /><Stat label="Tasks approved" value={done} hint={`${open} open`} /><Stat label="Verified activities" value={verified} /><Stat label="Last seen" value={<span className="text-[18px]">{m.lastSeenAt ? fmtDate(m.lastSeenAt) : 'never'}</span>} /></div>
      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <Card title="About">
            <div className="mb-4 flex items-center gap-4"><Avatar src={photoUrl(m)} name={m.name} size={72} /><p className="text-[13.5px] text-paper/65">{m.bio || 'No bio yet.'}</p></div>
            <DefList items={[['Email', <a key="e" href={`mailto:${m.email}`} className="text-emerald-soft hover:underline">{m.email}</a>], ['WhatsApp', m.phone], ['City', [m.city, m.province].filter(Boolean).join(', ')], ['Institution', [m.institutionName, m.campus].filter(Boolean).join(' · ')],
              ['Field', m.fieldOfStudy], ['Level · domain', [m.level, m.domain].filter(Boolean).join(' · ')], ['Skills', m.skills.join(', ')], ['Joined', fmtDate(m.joinedAt)]]} />
            <p className="mt-4 text-[12px] text-paper/40">Contact details are shared with you as their lead. Use them only for programme work.</p>
          </Card>
          <Card title="Recent tasks">{work.length ? <ul className="divide-y divide-white/[0.06]">{work.map((w) => <li key={String(w._id)} className="flex items-center justify-between gap-3 py-2 text-[13.5px]"><Link href={`/portal/tasks/${w.task?._id}`} className="truncate hover:text-emerald-soft">{w.task?.title ?? 'Removed task'}</Link><ReviewBadge status={w.status} /></li>)}</ul> : <p className="text-[13.5px] text-paper/55">No tasks yet.</p>}</Card>
          <Card title="Recent activities">{acts.length ? <ul className="divide-y divide-white/[0.06]">{acts.map((a) => <li key={String(a._id)} className="flex items-center justify-between gap-3 py-2 text-[13.5px]"><span className="min-w-0 truncate">{a.title} <span className="text-paper/45">· {fmtDate(a.date)}</span></span><ReviewBadge status={a.status} /></li>)}</ul> : <p className="text-[13.5px] text-paper/55">No activities logged.</p>}</Card>
          {reports.length > 0 && <Card title="Recent reports"><ul className="divide-y divide-white/[0.06]">{reports.map((r) => <li key={String(r._id)} className="flex items-center justify-between gap-3 py-2 text-[13.5px]"><span>{r.label} <span className="text-paper/45">· {fmtDate(r.createdAt)}</span></span><ReviewBadge status={r.status} /></li>)}</ul></Card>}
        </div>
        <div className="space-y-5">
          {canAssign && (
            <Card title={`Give ${m.name.replace(/^\[DEMO\]\s*/, '').split(' ')[0]} a task`}>
              <ActionForm action={leaderTask} className="space-y-3">
                <input type="hidden" name="members" value={id} />
                <Field label="Title"><input name="title" required maxLength={160} className={inputCls} /><FieldError name="title" /></Field>
                <Field label="Details"><textarea name="description" rows={3} maxLength={4000} className={inputCls} /></Field>
                <div className="grid grid-cols-2 gap-2"><Field label="Due"><input name="dueAt" type="date" className={inputCls} /><FieldError name="dueAt" /></Field><Field label="Points"><input name="points" type="number" min={0} max={50} defaultValue={10} className={inputCls} /></Field></div>
                <label className="flex items-center gap-2 text-[13.5px]"><input type="checkbox" name="needsEvidence" defaultChecked /> Proof is required</label>
                <SubmitButton pendingText="Sending…">Assign</SubmitButton>
              </ActionForm>
            </Card>
          )}
          {canRecommend && (
            <Card title="Recommend" description="For an award, a certificate, a bigger role — or to flag a concern. Goes to the programme team; the member does not see it.">
              <ActionForm action={recommend} resetOnSuccess className="space-y-3">
                <input type="hidden" name="member" value={id} />
                <textarea name="text" rows={4} required maxLength={1500} placeholder="What did they do, and what do you recommend?" aria-label="Recommendation" className={inputCls} /><FieldError name="text" />
                <SubmitButton variant="secondary">Send recommendation</SubmitButton>
              </ActionForm>
            </Card>
          )}
        </div>
      </div>
    </>
  );
}
