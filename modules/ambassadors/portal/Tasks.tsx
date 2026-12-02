// FILE: modules/ambassadors/portal/Tasks.tsx — my tasks
import Link from 'next/link';
import { Badge, Card, EmptyState, PageHeader, fmtDate } from '@/components/admin/ui';
import { Tabs } from '@/components/admin/kit';
import { requireMe } from '../access';
import { TaskWork } from '../models';
import { ReviewBadge, overdue } from '../components/ui';

export const metadata = { title: 'My tasks' };

export default async function Tasks({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  const me = await requireMe();
  const { show } = await searchParams;
  const all = await TaskWork.find({ member: me.member._id }).sort({ createdAt: -1 }).limit(300).populate<{ task: { _id: unknown; title: string; dueAt: Date | null; status: string; priority: string; points: number; createdBy: string } | null }>('task', 'title dueAt status priority points createdBy').lean();
  const rows = all.filter((w) => w.task);
  const todo = rows.filter((w) => ['todo', 'changes'].includes(w.status) && w.task!.status === 'open'), review = rows.filter((w) => w.status === 'submitted'), done = rows.filter((w) => !todo.includes(w) && !review.includes(w));
  const list = show === 'review' ? review : show === 'done' ? done : [...todo].sort((a, b) => (a.task!.dueAt?.getTime() ?? 9e15) - (b.task!.dueAt?.getTime() ?? 9e15));
  return (
    <>
      <PageHeader eyebrow="Me" title="My tasks" description="Tasks from your lead or the programme team. Open one to see the details and hand in your work." />
      <Tabs current={show === 'review' || show === 'done' ? `/portal/tasks?show=${show}` : '/portal/tasks'} tabs={[{ href: '/portal/tasks', label: 'To do', count: todo.length }, { href: '/portal/tasks?show=review', label: 'In review', count: review.length }, { href: '/portal/tasks?show=done', label: 'Finished', count: done.length }]} />
      {list.length ? (
        <Card padded={false}><ul className="divide-y divide-white/[0.06]">{list.map((w) => (
          <li key={String(w._id)}><Link href={`/portal/tasks/${w.task!._id}`} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 hover:bg-white/[0.03]">
            <span className="min-w-0"><span className="block truncate text-[14.5px] font-medium">{w.task!.title}</span><span className="block text-[12.5px] text-paper/50">from {w.task!.createdBy}{w.task!.points ? ` · ${w.task!.points} points` : ''}</span></span>
            <span className="flex shrink-0 items-center gap-2 text-[12.5px]">
              {w.task!.priority === 'high' && w.status === 'todo' && <Badge tone="red">High priority</Badge>}
              {w.status !== 'todo' ? <ReviewBadge status={w.status} /> : w.task!.status === 'closed' ? <Badge>Closed</Badge> : null}
              {w.task!.dueAt && ['todo', 'changes'].includes(w.status) && <span className={overdue(w.task!.dueAt) ? 'font-semibold text-rose' : 'text-paper/55'}>{overdue(w.task!.dueAt) ? 'was due' : 'due'} {fmtDate(w.task!.dueAt)}</span>}
            </span></Link></li>))}</ul></Card>
      ) : <Card><EmptyState title={show === 'review' ? 'Nothing is in review' : show === 'done' ? 'No finished tasks yet' : 'No tasks to do'} body={show ? undefined : 'When your lead assigns you something it appears here and you get a notification.'} /></Card>}
    </>
  );
}
