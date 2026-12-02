// FILE: modules/ambassadors/portal/Review.tsx — a leader's queue: only items from people inside their own area
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Badge, Card, EmptyState, PageHeader, fmtDate } from '@/components/admin/ui';
import ConfirmAction from '@/components/admin/ConfirmAction';
import { requireMe, scopedMemberIds } from '../access';
import { Activity, Proposal, Report, TaskWork } from '../models';
import { getSettings } from '../service';
import { escalateReport, leaderExtension, leaderReview } from '../actions/portal';
import { EvidenceView, Person, ReviewBadge } from '../components/ui';
import { ReviewBox } from '../components/Review';

export const metadata = { title: 'Review queue' };
type M = { _id: unknown; name: string; ambassadorId: string; photoKey: string | null; photoV: number } | null;
const mem = ['member', 'name ambassadorId photoKey photoV'] as const;

export default async function Review() {
  const me = await requireMe();
  const canWork = me.caps.has('work.review'), canRep = me.caps.has('report.review'), canProp = me.caps.has('proposal.review');
  if (!canWork && !canRep && !canProp) notFound();
  const id = me.member._id;
  const [w, r, p, t, settings] = await Promise.all([canWork ? scopedMemberIds('work.review') : [], canRep ? scopedMemberIds('report.review') : [], canProp ? scopedMemberIds('proposal.review') : [], me.caps.has('task.assign') ? scopedMemberIds('task.assign') : [], getSettings()]);
  const [work, acts, reports, proposals, ext] = await Promise.all([
    w.length ? TaskWork.find({ status: 'submitted', member: { $in: w } }).sort({ submittedAt: 1 }).limit(40).populate<{ member: M }>(...mem).populate<{ task: { _id: unknown; title: string; points: number } | null }>('task', 'title points').lean() : [],
    w.length ? Activity.find({ status: 'pending', member: { $in: w } }).sort({ createdAt: 1 }).limit(40).populate<{ member: M }>(...mem).lean() : [],
    canRep ? Report.find({ status: 'submitted', member: { $ne: id }, $or: [{ to: id }, { member: { $in: r } }] }).sort({ createdAt: 1 }).limit(30).populate<{ member: M }>(...mem).populate<{ unit: { name: string } | null }>('unit', 'name').lean() : [],
    p.length ? Proposal.find({ status: 'submitted', member: { $in: p } }).sort({ createdAt: 1 }).limit(30).populate<{ member: M }>(...mem).lean() : [],
    t.length ? TaskWork.find({ 'extension.status': 'asked', member: { $in: t } }).limit(20).populate<{ member: M }>(...mem).populate<{ task: { title: string } | null }>('task', 'title').lean() : [],
  ]);
  const total = work.length + acts.length + reports.length + proposals.length + ext.length;
  const maxPts = 30;
  return (
    <>
      <PageHeader eyebrow="My team" title="Review queue" description="Work from the people in your area that is waiting for you. Approve only what you have checked: points are a record, and the programme team can see every decision with your name on it." />
      {!total && <Card><EmptyState title="Nothing is waiting for you" body="Submitted tasks, logged activities, reports and proposals from your team will show up here." /></Card>}
      <div className="space-y-3">
        {ext.map((x) => x.member && (
          <Card key={String(x._id)}><div className="flex flex-wrap items-center justify-between gap-3"><div className="text-[13.5px]"><Badge tone="amber">Extension request</Badge> <b className="ml-1">{x.member.name}</b> · {x.task?.title} — until {fmtDate(x.extension.until)}<p className="mt-1 text-paper/60">{x.extension.reason}</p></div>
            <span className="flex gap-2"><ConfirmAction action={leaderExtension.bind(null, String(x._id), true)} variant="primary">Grant</ConfirmAction><ConfirmAction action={leaderExtension.bind(null, String(x._id), false)}>Decline</ConfirmAction></span></div></Card>))}
        {work.map((x) => x.member && (
          <Card key={String(x._id)}>
            <div className="flex flex-wrap items-center justify-between gap-2"><Person m={x.member} href={`/portal/team/${x.member._id}`} size={30} /><span className="text-[12.5px] text-paper/50">Task · submitted {fmtDate(x.submittedAt, true)}</span></div>
            <p className="mt-2 text-[14.5px] font-semibold"><Link href={`/portal/tasks/${x.task?._id}`} className="hover:text-emerald-soft">{x.task?.title}</Link>{x.task?.points ? <span className="ml-2 text-[12.5px] font-normal text-paper/50">{x.task.points} points on approval</span> : null}</p>
            <div className="mt-2"><EvidenceView note={x.note} links={x.links} files={x.files} /></div>
            <ReviewBox action={leaderReview} kind="work" id={String(x._id)} />
          </Card>))}
        {acts.map((a) => a.member && (
          <Card key={String(a._id)}>
            <div className="flex flex-wrap items-center justify-between gap-2"><Person m={a.member} href={`/portal/team/${a.member._id}`} size={30} /><span className="text-[12.5px] text-paper/50">Activity · {a.type} · {fmtDate(a.date)}{a.reach ? ` · ${a.reach} reached` : ''}</span></div>
            <p className="mt-2 text-[14.5px] font-semibold">{a.title}</p>
            <div className="mt-2"><EvidenceView note={a.note} links={a.links} files={a.files} /></div>
            <ReviewBox action={leaderReview} kind="activity" id={String(a._id)} points={settings.activityPoints} maxPoints={maxPts} />
          </Card>))}
        {reports.map((x) => x.member && (
          <Card key={String(x._id)}>
            <div className="flex flex-wrap items-center justify-between gap-2"><Person m={x.member} href={`/portal/team/${x.member._id}`} size={30} sub={`${x.member.ambassadorId} · ${x.unit?.name ?? ''}`} /><span className="flex items-center gap-2 text-[12.5px] text-paper/50">{x.escalated && <Badge tone="amber">Forwarded to you</Badge>}<ReviewBadge status={x.status} />{fmtDate(x.createdAt)}</span></div>
            <p className="mt-2 text-[14.5px] font-semibold">{x.label} <span className="text-[12.5px] font-normal text-paper/50">· {x.period} report</span></p>
            <p className="mt-1 text-[12.5px] text-paper/55">{x.metrics.events} events · {x.metrics.reached} people reached · {x.metrics.recruited} new members</p>
            <div className="mt-2 space-y-2 text-[13.5px] text-paper/80">{([['Summary', x.summary], ['Highlights', x.highlights], ['Challenges', x.challenges], ['Next steps', x.next]] as const).filter((y) => y[1]).map(([k, v]) => <p key={k} className="whitespace-pre-line"><span className="font-semibold text-paper/55">{k}: </span>{v}</p>)}</div>
            <ReviewBox action={leaderReview} kind="report" id={String(x._id)} />
            <div className="mt-2"><ConfirmAction action={escalateReport.bind(null, String(x._id))} variant="ghost" confirm="Forward this report to the person you report to?">Forward upward ↑</ConfirmAction></div>
          </Card>))}
        {proposals.map((x) => x.member && (
          <Card key={String(x._id)}>
            <div className="flex flex-wrap items-center justify-between gap-2"><Person m={x.member} href={`/portal/team/${x.member._id}`} size={30} /><span className="text-[12.5px] text-paper/50">Proposal · {x.kind} · {fmtDate(x.createdAt)}</span></div>
            <p className="mt-2 text-[14.5px] font-semibold">{x.title}{x.proposedDate ? <span className="ml-2 text-[12.5px] font-normal text-paper/50">{x.proposedDate}</span> : null}</p>
            <div className="mt-2 space-y-2 text-[13.5px] text-paper/80">{([['Idea', x.description], ['Objectives', x.objectives], ['Budget', x.budget], ['Needs from CCP', x.needs]] as const).filter((y) => y[1]).map(([k, v]) => <p key={k} className="whitespace-pre-line"><span className="font-semibold text-paper/55">{k}: </span>{v}</p>)}</div>
            <ReviewBox action={leaderReview} kind="proposal" id={String(x._id)} />
          </Card>))}
      </div>
    </>
  );
}
