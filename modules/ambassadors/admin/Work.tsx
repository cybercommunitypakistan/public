// FILE: modules/ambassadors/admin/Work.tsx — tasks, the review queue, reports and proposals for the whole programme
import Link from 'next/link';
import { requirePermission } from '@/lib/auth/guard';
import { db } from '@/lib/db';
import { Badge, Card, EmptyState, Field, PageHeader, Table, Td, fmtDate, inputCls } from '@/components/admin/ui';
import { PAGE_SIZE, Pagination, Tabs, pageOf } from '@/components/admin/kit';
import { BulkForm, RowCheck } from '@/components/admin/Bulk';
import ActionForm, { FieldError, SubmitButton } from '@/components/admin/ActionForm';
import ConfirmAction from '@/components/admin/ConfirmAction';
import { Activity, Proposal, Report, Task, TaskWork } from '../models';
import { getSettings, unitOptions } from '../service';
import { createTaskAction, decideExtension, reviewAction, reviewBulk } from '../actions/work';
import { EvidenceView, Feedback, Person, ReviewBadge, UnitSelect, overdue } from '../components/ui';
import { ReviewBox } from '../components/Review';

export const metadata = { title: 'Tasks & reviews' };
const PATH = '/admin/ambassadors/work';
type M = { _id: unknown; name: string; ambassadorId: string; photoKey: string | null; photoV: number } | null;
const mem = ['member', 'name ambassadorId photoKey photoV'] as const;

export function TargetFields({ units }: { units: { id: string; label: string }[] }) {
  return (
    <fieldset className="space-y-2 rounded-lg border border-white/[0.08] p-3">
      <legend className="px-1 text-[12.5px] font-medium text-paper/70">Who is it for?</legend>
      <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-[13px]">
        {[['all', 'All ambassadors'], ['unit', 'One unit and everything below it'], ['leaders', 'Everyone in a leadership role'], ['secureher', 'SecureHer members'], ['ids', 'Specific people']].map(([v, l], i) => <label key={v} className="flex items-center gap-1.5"><input type="radio" name="target" value={v} defaultChecked={i === 1} /> {l}</label>)}
      </div>
      <UnitSelect units={units} empty="Unit (when “one unit” is chosen)…" />
      <input name="memberIds" placeholder="Ambassador IDs (when “specific people”): CCP-AMB-0001, CCP-AMB-0002" className={inputCls} />
    </fieldset>
  );
}

export default async function Work({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requirePermission('amb.review');
  const sp = await searchParams;
  const tab = ['review', 'reports', 'proposals', 'activities'].includes(sp.tab ?? '') ? sp.tab! : 'tasks';
  const page = pageOf(sp.page);
  await db.connect();
  const [nWork, nAct, nRep, nProp, nExt, settings] = await Promise.all([TaskWork.countDocuments({ status: 'submitted' }), Activity.countDocuments({ status: 'pending' }), Report.countDocuments({ status: 'submitted' }), Proposal.countDocuments({ status: 'submitted' }), TaskWork.countDocuments({ 'extension.status': 'asked' }), getSettings()]);
  const tabs = <Tabs current={tab === 'tasks' ? PATH : `${PATH}?tab=${tab}`} tabs={[{ href: PATH, label: 'Tasks' }, { href: `${PATH}?tab=review`, label: 'Review queue', count: nWork + nAct + nExt }, { href: `${PATH}?tab=reports`, label: 'Reports', count: nRep }, { href: `${PATH}?tab=proposals`, label: 'Proposals', count: nProp }, { href: `${PATH}?tab=activities`, label: 'All activities' }]} />;
  const head = <PageHeader eyebrow="Ambassador programme" title="Tasks & reviews" description="Leaders review the work of their own teams in the portal. Here you see everything, and can decide anything that nobody has picked up."
    actions={<><a href="/api/amb/export?what=activities" className="rounded-lg border border-white/12 px-3.5 py-2 text-[13.5px] font-semibold hover:bg-white/[0.06]">Export activities</a><a href="/api/amb/export?what=reports" className="rounded-lg border border-white/12 px-3.5 py-2 text-[13.5px] font-semibold hover:bg-white/[0.06]">Export reports</a></>} />;

  if (tab === 'tasks') {
    const [tasks, total, units] = await Promise.all([Task.find().sort({ status: -1, createdAt: -1 }).skip((page - 1) * PAGE_SIZE).limit(PAGE_SIZE).populate<{ unit: { name: string } | null }>('unit', 'name').lean(), Task.countDocuments(), unitOptions()]);
    const prog = await TaskWork.aggregate<{ _id: { task: unknown; status: string }; n: number }>([{ $match: { task: { $in: tasks.map((t) => t._id) } } }, { $group: { _id: { task: '$task', status: '$status' }, n: { $sum: 1 } } }]);
    const count = (t: unknown, s: string) => prog.find((p) => String(p._id.task) === String(t) && p._id.status === s)?.n ?? 0;
    return (<>{head}{tabs}
      <div className="grid gap-5 lg:grid-cols-3">
        <Card padded={false} className="lg:col-span-2">
          {tasks.length ? <Table head={['Task', 'For', 'Due', 'Progress', '']}>{tasks.map((t) => (
            <tr key={String(t._id)} className="hover:bg-white/[0.03]">
              <Td><Link href={`${PATH}/tasks/${t._id}`} className="font-medium text-paper hover:text-emerald-soft">{t.title}</Link><span className="block text-[12px] text-paper/45">by {t.createdBy} · {fmtDate(t.createdAt)}{t.points ? ` · ${t.points} pts` : ''}</span></Td>
              <Td className="text-[13px]">{t.unit?.name ?? 'Selected people'}<span className="block text-[12px] text-paper/45">{t.assigned} assigned</span></Td>
              <Td className={`whitespace-nowrap text-[13px] ${t.status === 'open' && overdue(t.dueAt) ? 'text-rose' : 'text-paper/60'}`}>{t.dueAt ? fmtDate(t.dueAt) : '—'}</Td>
              <Td className="text-[12.5px]"><span className="text-emerald-soft">{count(t._id, 'approved')} done</span>{count(t._id, 'submitted') ? <span className="text-amber-200"> · {count(t._id, 'submitted')} to review</span> : null}</Td>
              <Td>{t.status === 'closed' ? <Badge>Closed</Badge> : t.priority === 'high' ? <Badge tone="red">High</Badge> : null}</Td>
            </tr>))}</Table> : <div className="p-5"><EmptyState title="No tasks yet" body="Create the first one on the right. Leaders can also assign tasks to their own teams from the portal." /></div>}
          <Pagination page={page} pages={Math.ceil(total / PAGE_SIZE)} total={total} params={sp} path={PATH} />
        </Card>
        <Card title="New task">
          <ActionForm action={createTaskAction} className="space-y-3">
            <Field label="Title"><input name="title" required maxLength={160} className={inputCls} /><FieldError name="title" /></Field>
            <Field label="What needs to be done"><textarea name="description" rows={4} maxLength={4000} className={inputCls} /></Field>
            <TargetFields units={units} />
            <div className="grid grid-cols-3 gap-3">
              <Field label="Due"><input name="dueAt" type="date" className={inputCls} /></Field>
              <Field label="Priority"><select name="priority" defaultValue="normal" className={inputCls}><option value="low">Low</option><option value="normal">Normal</option><option value="high">High</option></select></Field>
              <Field label="Points"><input name="points" type="number" min={0} max={500} defaultValue={10} className={inputCls} /></Field>
            </div>
            <label className="flex items-center gap-2 text-[13.5px]"><input type="checkbox" name="needsEvidence" defaultChecked /> Proof is required (link, photo or PDF)</label>
            <SubmitButton pendingText="Sending…">Assign task</SubmitButton>
          </ActionForm>
        </Card>
      </div></>);
  }

  if (tab === 'review') {
    const [work, acts, ext] = await Promise.all([
      TaskWork.find({ status: 'submitted' }).sort({ submittedAt: 1 }).limit(40).populate<{ member: M }>(...mem).populate<{ task: { _id: unknown; title: string; points: number } | null }>('task', 'title points').lean(),
      Activity.find({ status: 'pending' }).sort({ createdAt: 1 }).limit(40).populate<{ member: M }>(...mem).lean(),
      TaskWork.find({ 'extension.status': 'asked' }).limit(20).populate<{ member: M }>(...mem).populate<{ task: { title: string; dueAt: Date | null } | null }>('task', 'title dueAt').lean(),
    ]);
    return (<>{head}{tabs}
      {ext.length > 0 && <Card title="Deadline extension requests" className="mb-5"><ul className="divide-y divide-white/[0.06]">{ext.map((w) => (
        <li key={String(w._id)} className="flex flex-wrap items-center justify-between gap-3 py-2.5 text-[13.5px]"><span><b>{w.member?.name}</b> · {w.task?.title} — wants until {fmtDate(w.extension.until)}<span className="block text-paper/55">{w.extension.reason}</span></span>
          <span className="flex gap-2"><ConfirmAction action={decideExtension.bind(null, String(w._id), true)} variant="primary">Grant</ConfirmAction><ConfirmAction action={decideExtension.bind(null, String(w._id), false)}>Decline</ConfirmAction></span></li>))}</ul></Card>}
      {work.length + acts.length ? (
        <BulkForm action={reviewBulk} actions={[['approve', 'Approve / verify', 'Approve {n} item(s)? Activities get the default points.']]}>
          <div className="space-y-3 pt-3">
            {work.map((w) => w.member && (
              <Card key={String(w._id)}>
                <div className="flex items-start gap-3"><span className="pt-1"><RowCheck id={`work:${w._id}`} label={w.task?.title} /></span><div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-2"><Person m={w.member} href={`/admin/ambassadors/members/${w.member._id}`} size={30} /><span className="text-[12.5px] text-paper/50">Task · submitted {fmtDate(w.submittedAt, true)}</span></div>
                  <p className="mt-2 text-[14px] font-semibold"><Link href={`${PATH}/tasks/${w.task?._id}`} className="hover:text-emerald-soft">{w.task?.title}</Link>{w.task?.points ? <span className="ml-2 text-[12.5px] font-normal text-paper/50">{w.task.points} points on approval</span> : null}</p>
                  <div className="mt-2"><EvidenceView note={w.note} links={w.links} files={w.files} /></div>
                  <ReviewBox action={reviewAction} kind="work" id={String(w._id)} />
                </div></div>
              </Card>))}
            {acts.map((a) => a.member && (
              <Card key={String(a._id)}>
                <div className="flex items-start gap-3"><span className="pt-1"><RowCheck id={`activity:${a._id}`} label={a.title} /></span><div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-2"><Person m={a.member} href={`/admin/ambassadors/members/${a.member._id}`} size={30} /><span className="text-[12.5px] text-paper/50">Activity · {a.type} · {fmtDate(a.date)}{a.reach ? ` · ${a.reach} reached` : ''}</span></div>
                  <p className="mt-2 text-[14px] font-semibold">{a.title}</p>
                  <div className="mt-2"><EvidenceView note={a.note} links={a.links} files={a.files} /></div>
                  <ReviewBox action={reviewAction} kind="activity" id={String(a._id)} points={settings.activityPoints} />
                </div></div>
              </Card>))}
          </div>
        </BulkForm>
      ) : <Card><EmptyState title="Nothing is waiting for review" body="Submitted tasks and logged activities appear here until a leader or you decide on them." /></Card>}
    </>);
  }

  if (tab === 'reports' || tab === 'proposals') {
    const isRep = tab === 'reports';
    const f = sp.show === 'all' ? {} : { status: 'submitted' as const };
    const [reports, proposals, total] = await Promise.all([
      isRep ? Report.find(f).sort({ createdAt: -1 }).skip((page - 1) * 20).limit(20).populate<{ member: M }>(...mem).populate<{ to: { name: string } | null }>('to', 'name').populate<{ unit: { name: string } | null }>('unit', 'name').lean() : [],
      !isRep ? Proposal.find(f).sort({ createdAt: -1 }).skip((page - 1) * 20).limit(20).populate<{ member: M }>(...mem).populate<{ unit: { name: string } | null }>('unit', 'name').lean() : [],
      isRep ? Report.countDocuments(f) : Proposal.countDocuments(f),
    ]);
    return (<>{head}{tabs}
      <p className="mb-3 text-[13px] text-paper/60">{sp.show === 'all' ? 'Showing everything.' : 'Showing only what is waiting.'} <Link href={`${PATH}?tab=${tab}${sp.show === 'all' ? '' : '&show=all'}`} className="text-emerald-soft underline">{sp.show === 'all' ? 'Only waiting' : 'Show all'}</Link></p>
      <div className="space-y-3">
        {reports.map((r) => r.member && (
          <Card key={String(r._id)}>
            <div className="flex flex-wrap items-center justify-between gap-2"><Person m={r.member} href={`/admin/ambassadors/members/${r.member._id}`} size={30} sub={`${r.member.ambassadorId} · ${r.unit?.name ?? 'no unit'}`} /><span className="flex items-center gap-2 text-[12.5px] text-paper/50">{r.escalated && <Badge tone="amber">Escalated</Badge>}<ReviewBadge status={r.status} />{fmtDate(r.createdAt)}</span></div>
            <p className="mt-2 text-[14px] font-semibold">{r.label} <span className="text-[12.5px] font-normal text-paper/50">· {r.period} report · sent to {r.to?.name ?? 'programme team'}</span></p>
            <p className="mt-1 text-[12.5px] text-paper/55">{r.metrics.events} events · {r.metrics.reached} people reached · {r.metrics.recruited} recruited</p>
            <div className="mt-2 space-y-2 text-[13.5px] text-paper/80">{([['Summary', r.summary], ['Highlights', r.highlights], ['Challenges', r.challenges], ['Next steps', r.next]] as const).filter((x) => x[1]).map(([k, v]) => <p key={k} className="whitespace-pre-line"><span className="font-semibold text-paper/55">{k}: </span>{v}</p>)}</div>
            <Feedback text={r.feedback} by={r.reviewedBy} at={r.reviewedAt} />
            {r.status === 'submitted' && <ReviewBox action={reviewAction} kind="report" id={String(r._id)} />}
          </Card>))}
        {proposals.map((p) => p.member && (
          <Card key={String(p._id)}>
            <div className="flex flex-wrap items-center justify-between gap-2"><Person m={p.member} href={`/admin/ambassadors/members/${p.member._id}`} size={30} sub={`${p.member.ambassadorId} · ${p.unit?.name ?? 'no unit'}`} /><span className="flex items-center gap-2 text-[12.5px] text-paper/50"><ReviewBadge status={p.status} />{fmtDate(p.createdAt)}</span></div>
            <p className="mt-2 text-[14px] font-semibold">{p.title} <span className="text-[12.5px] font-normal text-paper/50">· {p.kind}{p.proposedDate ? ` · ${p.proposedDate}` : ''}{p.budget ? ` · budget: ${p.budget}` : ''}</span></p>
            <div className="mt-2 space-y-2 text-[13.5px] text-paper/80">{([['Idea', p.description], ['Objectives', p.objectives], ['Needs from CCP', p.needs]] as const).filter((x) => x[1]).map(([k, v]) => <p key={k} className="whitespace-pre-line"><span className="font-semibold text-paper/55">{k}: </span>{v}</p>)}</div>
            <Feedback text={p.feedback} by={p.reviewedBy} at={p.reviewedAt} />
            {p.status === 'submitted' && <ReviewBox action={reviewAction} kind="proposal" id={String(p._id)} />}
          </Card>))}
        {!reports.length && !proposals.length && <Card><EmptyState title={isRep ? 'No reports waiting' : 'No proposals waiting'} body={isRep ? 'Reports go to the member’s lead first. They also appear here so nothing gets lost when a unit has no lead.' : 'Members propose events, campaigns and partnerships from the portal.'} /></Card>}
      </div>
      <Pagination page={page} pages={Math.ceil(total / 20)} total={total} params={sp} path={PATH} />
    </>);
  }

  const [rows, total] = await Promise.all([Activity.find().sort({ date: -1 }).skip((page - 1) * PAGE_SIZE).limit(PAGE_SIZE).populate<{ member: M }>(...mem).lean(), Activity.countDocuments()]);
  return (<>{head}{tabs}
    <Card padded={false}>
      {rows.length ? <Table head={['Activity', 'Ambassador', 'Date', 'Reach', 'Points', 'Status']}>{rows.map((a) => (
        <tr key={String(a._id)}><Td><span className="font-medium text-paper">{a.title}</span><span className="block text-[12px] text-paper/45">{a.type}</span></Td><Td>{a.member ? <Person m={a.member} href={`/admin/ambassadors/members/${a.member._id}`} size={28} /> : '—'}</Td>
          <Td className="whitespace-nowrap text-paper/60">{fmtDate(a.date)}</Td><Td>{a.reach || '—'}</Td><Td>{a.points || '—'}</Td><Td><ReviewBadge status={a.status} /></Td></tr>))}</Table>
        : <div className="p-5"><EmptyState title="No activities logged yet" /></div>}
      <Pagination page={page} pages={Math.ceil(total / PAGE_SIZE)} total={total} params={sp} path={PATH} />
    </Card></>);
}
