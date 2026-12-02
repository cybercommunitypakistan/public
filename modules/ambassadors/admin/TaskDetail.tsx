// FILE: modules/ambassadors/admin/TaskDetail.tsx — one task: who has it, what they handed in, review
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requirePermission } from '@/lib/auth/guard';
import { db } from '@/lib/db';
import { Badge, Card, PageHeader, fmtDate } from '@/components/admin/ui';
import { Stat } from '@/components/admin/kit';
import ConfirmAction from '@/components/admin/ConfirmAction';
import { isId } from '@/lib/admin/result';
import { Task, TaskWork } from '../models';
import { closeTask, deleteTask, reviewAction } from '../actions/work';
import { EvidenceView, Feedback, Person, ReviewBadge, overdue } from '../components/ui';
import { ReviewBox } from '../components/Review';

export const metadata = { title: 'Task' };

export default async function TaskDetail({ params }: { params: Promise<{ id: string }> }) {
  await requirePermission('amb.review');
  const { id } = await params;
  if (!isId(id)) notFound();
  await db.connect();
  const t = await Task.findById(id).populate<{ unit: { name: string } | null }>('unit', 'name').lean();
  if (!t) notFound();
  const work = await TaskWork.find({ task: id }).sort({ status: 1, submittedAt: -1 }).limit(500).populate<{ member: { _id: unknown; name: string; ambassadorId: string; photoKey: string | null; photoV: number } | null }>('member', 'name ambassadorId photoKey photoV').lean();
  const n = (s: string) => work.filter((w) => w.status === s).length;
  const order = ['submitted', 'changes', 'todo', 'approved', 'rejected'];
  return (
    <>
      <PageHeader eyebrow={<Link href="/admin/ambassadors/work" className="hover:underline">← Tasks</Link>} title={t.title}
        description={`For ${t.unit?.name ?? 'selected people'} · by ${t.createdBy} · ${fmtDate(t.createdAt)}${t.dueAt ? ` · due ${fmtDate(t.dueAt)}` : ''}${t.points ? ` · ${t.points} points` : ''}`}
        actions={<>{t.status === 'closed' ? <Badge>Closed</Badge> : overdue(t.dueAt) ? <Badge tone="red">Past due</Badge> : <Badge tone="green">Open</Badge>}
          <ConfirmAction action={closeTask.bind(null, id, t.status === 'open')} variant="secondary" confirm={t.status === 'open' ? 'Close this task? Members can no longer submit.' : undefined}>{t.status === 'open' ? 'Close task' : 'Reopen'}</ConfirmAction>
          <ConfirmAction action={deleteTask.bind(null, id)} confirm="Delete this task? Only possible while nobody has submitted anything." redirectTo="/admin/ambassadors/work">Delete</ConfirmAction></>} />
      {t.description && <Card className="mb-5"><p className="whitespace-pre-line text-[14px] text-paper/80">{t.description}</p><p className="mt-2 text-[12.5px] text-paper/45">{t.needsEvidence ? 'Proof required.' : 'Proof optional.'}</p></Card>}
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Assigned" value={work.length} /><Stat label="Approved" value={n('approved')} /><Stat label="Waiting for review" value={n('submitted')} tone={n('submitted') ? 'warn' : undefined} /><Stat label="Not started" value={n('todo')} />
      </div>
      <div className="space-y-3">
        {[...work].sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status)).map((w) => w.member && (
          <Card key={String(w._id)}>
            <div className="flex flex-wrap items-center justify-between gap-2"><Person m={w.member} href={`/admin/ambassadors/members/${w.member._id}`} size={30} /><span className="flex items-center gap-2 text-[12.5px] text-paper/50">{w.submittedAt ? `submitted ${fmtDate(w.submittedAt, true)}` : ''}<ReviewBadge status={w.status} /></span></div>
            {w.status !== 'todo' && <div className="mt-2"><EvidenceView note={w.note} links={w.links} files={w.files} /></div>}
            <Feedback text={w.feedback} by={w.reviewedBy} at={w.reviewedAt} />
            {w.status === 'submitted' && <ReviewBox action={reviewAction} kind="work" id={String(w._id)} />}
          </Card>))}
      </div>
    </>
  );
}
