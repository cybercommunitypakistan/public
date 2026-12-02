// FILE: modules/ambassadors/portal/TaskView.tsx — one task: hand in my work; leaders also see and review their team's submissions
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Badge, Card, Field, PageHeader, fmtDate, inputCls } from '@/components/admin/ui';
import ActionForm, { FieldError, SubmitButton } from '@/components/admin/ActionForm';
import { isId } from '@/lib/admin/result';
import { requireMe, scopedMemberIds } from '../access';
import { Task, TaskWork } from '../models';
import { askExtension, leaderReview, submitWork } from '../actions/portal';
import { EvidenceView, Feedback, Person, ReviewBadge, overdue } from '../components/ui';
import { EvidenceInput } from '../components/Uploads';
import { ReviewBox } from '../components/Review';

export const metadata = { title: 'Task' };

export default async function TaskView({ params }: { params: Promise<{ id: string }> }) {
  const me = await requireMe();
  const { id } = await params;
  if (!isId(id)) notFound();
  const t = await Task.findById(id).lean();
  if (!t) notFound();
  const mine = await TaskWork.findOne({ task: id, member: me.member._id }).lean();
  // a leader sees the submissions of people inside their own area only
  const scope = me.caps.has('work.review') ? await scopedMemberIds('work.review') : [];
  const team = scope.length ? await TaskWork.find({ task: id, member: { $in: scope } }).sort({ status: 1 }).limit(300).populate<{ member: { _id: unknown; name: string; ambassadorId: string; photoKey: string | null; photoV: number } | null }>('member', 'name ambassadorId photoKey photoV').lean() : [];
  if (!mine && !team.length && String(t.createdByMember ?? '') !== String(me.member._id)) notFound();
  const canSubmit = mine && t.status === 'open' && ['todo', 'changes'].includes(mine.status);
  const order = ['submitted', 'changes', 'todo', 'approved', 'rejected'];
  return (
    <>
      <PageHeader eyebrow={<Link href="/portal/tasks" className="hover:underline">← My tasks</Link>} title={t.title}
        description={`From ${t.createdBy} · ${fmtDate(t.createdAt)}${t.points ? ` · ${t.points} points when approved` : ''}`}
        actions={<>{t.status === 'closed' ? <Badge>Closed</Badge> : t.dueAt ? <Badge tone={overdue(t.dueAt) ? 'red' : 'blue'}>{overdue(t.dueAt) ? 'Was due' : 'Due'} {fmtDate(t.dueAt)}</Badge> : <Badge>No deadline</Badge>}{mine && mine.status !== 'todo' && <ReviewBadge status={mine.status} />}</>} />
      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <Card title="What to do"><p className="whitespace-pre-line text-[14.5px] leading-relaxed text-paper/85">{t.description || 'No extra details were given. Ask the person who assigned it if anything is unclear.'}</p>
            <p className="mt-3 text-[12.5px] text-paper/50">{t.needsEvidence ? 'Proof is required: a link, a photo or a PDF.' : 'Proof is optional for this task.'}</p></Card>
          {mine && (
            <Card title={canSubmit ? (mine.status === 'changes' ? 'Update and send again' : 'Hand in your work') : 'Your submission'}>
              {mine.status === 'changes' && <div className="mb-4"><Feedback text={mine.feedback} by={mine.reviewedBy} at={mine.reviewedAt} /></div>}
              {canSubmit ? (
                <ActionForm action={submitWork} className="space-y-4">
                  <input type="hidden" name="id" value={String(mine._id)} />
                  <Field label="What did you do?"><textarea name="note" rows={5} required maxLength={3000} defaultValue={mine.note} placeholder="Describe what you did, where, with whom and the result." className={inputCls} /><FieldError name="note" /></Field>
                  <EvidenceInput links={mine.links.join('\n')} files={mine.files} required={t.needsEvidence} /><FieldError name="links" />
                  <SubmitButton pendingText="Sending…">Submit for review</SubmitButton>
                </ActionForm>
              ) : mine.status === 'todo' ? <p className="text-[14px] text-paper/60">This task is closed, so nothing can be submitted any more.</p> : (<>
                <EvidenceView note={mine.note} links={mine.links} files={mine.files} />
                <p className="mt-3 text-[12.5px] text-paper/45">Submitted {fmtDate(mine.submittedAt, true)}{mine.status === 'submitted' ? ' · waiting for review' : ''}</p>
                {mine.status !== 'changes' && <Feedback text={mine.feedback} by={mine.reviewedBy} at={mine.reviewedAt} />}
              </>)}
            </Card>
          )}
          {team.length > 0 && (
            <Card title={`Your team’s work (${team.filter((w) => w.status === 'approved').length} of ${team.length} approved)`}>
              <ul className="divide-y divide-white/[0.06]">{[...team].sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status)).map((w) => w.member && (
                <li key={String(w._id)} className="py-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2"><Person m={w.member} href={`/portal/team/${w.member._id}`} size={30} /><ReviewBadge status={w.status} /></div>
                  {w.status !== 'todo' && <div className="mt-2"><EvidenceView note={w.note} links={w.links} files={w.files} /></div>}
                  <Feedback text={w.feedback} by={w.reviewedBy} at={w.reviewedAt} />
                  {w.status === 'submitted' && <ReviewBox action={leaderReview} kind="work" id={String(w._id)} />}
                </li>))}</ul>
            </Card>
          )}
        </div>
        <div className="space-y-5">
          {canSubmit && t.dueAt && (
            <Card title="Need more time?" description="Ask before the deadline if you can.">
              {mine!.extension?.status === 'asked' ? <p className="text-[13.5px] text-amber-100">You asked for an extension until {fmtDate(mine!.extension.until)}. Waiting for an answer.</p> : (
                <ActionForm action={askExtension} className="space-y-3">
                  {mine!.extension?.status && <p className="text-[13px] text-paper/60">Your last request was {mine!.extension.status}{mine!.extension.status === 'granted' ? ` until ${fmtDate(mine!.extension.until)}` : ''}.</p>}
                  <input type="hidden" name="id" value={String(mine!._id)} />
                  <Field label="New date"><input name="until" type="date" required className={inputCls} /><FieldError name="until" /></Field>
                  <Field label="Reason"><textarea name="reason" rows={2} required maxLength={500} className={inputCls} /><FieldError name="reason" /></Field>
                  <SubmitButton variant="secondary">Ask for an extension</SubmitButton>
                </ActionForm>)}
            </Card>
          )}
          <Card title="How review works"><p className="text-[13.5px] leading-relaxed text-paper/65">After you submit, your lead (or the programme team) checks the proof. Approved work earns the task’s points. If something is missing it comes back to you with a note — fix it and send it again.</p></Card>
        </div>
      </div>
    </>
  );
}
