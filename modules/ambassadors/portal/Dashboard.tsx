// FILE: modules/ambassadors/portal/Dashboard.tsx — what needs my attention today
import Link from 'next/link';
import { Card, LinkButton, fmtDate } from '@/components/admin/ui';
import { Avatar, Stat } from '@/components/admin/kit';
import { ACCESS_STATUSES } from '../config';
import { myUnitChain, requireMe, scopeFilter } from '../access';
import { Activity, Announcement, Member, Notification, Report, Task, TaskWork } from '../models';
import { getSettings, managerOf } from '../service';
import { Person, SecureHerTag, overdue, photoUrl } from '../components/ui';

export const metadata = { title: 'Dashboard' };

export default async function Dashboard() {
  const me = await requireMe();
  const { member } = me, id = member._id;
  const chain = await myUnitChain();
  const [work, sentBack, pendingActs, lastReport, anns, notes, boss, settings, approved] = await Promise.all([
    TaskWork.find({ member: id, status: { $in: ['todo', 'changes'] } }).populate<{ task: { _id: unknown; title: string; dueAt: Date | null; status: string; priority: string; points: number } | null }>('task', 'title dueAt status priority points').limit(50).lean(),
    Activity.countDocuments({ member: id, status: 'changes' }), Activity.countDocuments({ member: id, status: 'pending' }),
    Report.findOne({ member: id }).sort({ createdAt: -1 }).select('createdAt label status').lean(),
    Announcement.find({ $and: [{ $or: [{ units: { $size: 0 } }, { units: { $in: chain } }] }, ...(member.secureHer ? [] : [{ secureHerOnly: false }]), ...(me.isLeader ? [] : [{ leadersOnly: false }])] }).sort({ pinned: -1, createdAt: -1 }).limit(3).lean(),
    Notification.find({ member: id, readAt: null }).sort({ createdAt: -1 }).limit(5).lean(), managerOf(member), getSettings(),
    TaskWork.countDocuments({ member: id, status: 'approved' }),
  ]);
  const open = work.filter((w) => w.task?.status === 'open').sort((a, b) => (a.task?.dueAt?.getTime() ?? 9e15) - (b.task?.dueAt?.getTime() ?? 9e15));
  const late = open.filter((w) => overdue(w.task?.dueAt)).length;
  const team = me.caps.has('team.view') ? await Member.countDocuments({ $and: [await scopeFilter('team.view'), { status: { $in: ACCESS_STATUSES } }] }) : 0;
  const myTasks = me.caps.has('task.assign') ? await Task.find({ createdByMember: id, status: 'open' }).sort({ createdAt: -1 }).limit(4).select('title assigned dueAt').lean() : [];
  const first = member.name.replace(/^\[DEMO\]\s*/, '').split(' ')[0];
  const reportOld = !lastReport || Date.now() - lastReport.createdAt.getTime() > 35 * 864e5;

  return (
    <>
      <div className="mb-6 flex flex-wrap items-center gap-4">
        <Avatar src={photoUrl(member)} name={member.name} size={64} />
        <div className="min-w-0 flex-1">
          <h1 className="text-[24px] font-bold leading-tight">Hello, {first}</h1>
          <p className="mt-0.5 text-[14px] text-paper/60"><span className="font-mono text-paper/80">{member.ambassadorId}</span> · {me.appts.length ? me.appts.map((a) => `${a.acting ? 'Acting ' : ''}${a.designation.name}, ${a.unit.name}`).join(' · ') : 'Not assigned to a unit yet'} {member.secureHer && <SecureHerTag />}</p>
        </div>
        <LinkButton href="/portal/activities">Log an activity</LinkButton>
      </div>
      {!me.appts.length && <div className="mb-5 rounded-lg border border-amber-400/30 bg-amber-400/10 px-4 py-3 text-[13.5px] text-amber-100">You are not placed in a unit yet, so you have no team lead and get no team tasks. The programme team will assign you; you can already log activities and read the assets.</div>}
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Tasks to do" value={open.length} hint={late ? `${late} past the due date` : 'nothing overdue'} href="/portal/tasks" tone={late ? 'bad' : undefined} />
        <Stat label="Points" value={member.points} hint="from verified work" href="/portal/achievements" />
        <Stat label="Tasks approved" value={approved} href="/portal/tasks?show=done" />
        {me.caps.has('team.view') ? <Stat label="People in my area" value={team} href="/portal/team" /> : <Stat label="Activities in review" value={pendingActs} href="/portal/activities" />}
      </div>
      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <Card title="To do" actions={<Link href="/portal/tasks" className="text-[13px] font-semibold text-emerald-soft hover:underline">All tasks</Link>}>
            <ul className="divide-y divide-white/[0.06]">
              {open.slice(0, 6).map((w) => (
                <li key={String(w._id)} className="flex items-center justify-between gap-3 py-2.5">
                  <Link href={`/portal/tasks/${w.task?._id}`} className="min-w-0"><span className="block truncate text-[14px] font-medium hover:text-emerald-soft">{w.task?.title}</span>
                    <span className="block text-[12.5px] text-paper/50">{w.status === 'changes' ? <span className="text-sky-200">Sent back — changes needed</span> : w.task?.priority === 'high' ? <span className="text-rose">High priority</span> : 'Not started'}{w.task?.points ? ` · ${w.task.points} points` : ''}</span></Link>
                  <span className={`shrink-0 text-[12.5px] ${overdue(w.task?.dueAt) ? 'font-semibold text-rose' : 'text-paper/50'}`}>{w.task?.dueAt ? `${overdue(w.task.dueAt) ? 'was due' : 'due'} ${fmtDate(w.task.dueAt)}` : 'no deadline'}</span>
                </li>))}
              {sentBack > 0 && <li className="flex items-center justify-between gap-3 py-2.5 text-[14px]"><span>{sentBack} activit{sentBack === 1 ? 'y was' : 'ies were'} sent back for changes</span><Link href="/portal/activities" className="text-[13px] font-semibold text-emerald-soft hover:underline">Fix</Link></li>}
              {reportOld && me.appts.length > 0 && <li className="flex items-center justify-between gap-3 py-2.5 text-[14px]"><span>{lastReport ? `Your last report was ${fmtDate(lastReport.createdAt)}.` : 'You have not filed a report yet.'} <span className="text-paper/50">Reports are due: {settings.reportDay}.</span></span><Link href="/portal/reports" className="shrink-0 text-[13px] font-semibold text-emerald-soft hover:underline">Write report</Link></li>}
              {!open.length && !sentBack && !(reportOld && me.appts.length) && <li className="py-2.5 text-[14px] text-paper/55">You are all caught up. Did something this week? Log it as an activity so it counts.</li>}
            </ul>
          </Card>
          {myTasks.length > 0 && (
            <Card title="Tasks I assigned" actions={<Link href="/portal/team" className="text-[13px] font-semibold text-emerald-soft hover:underline">Assign a task</Link>}>
              <ul className="divide-y divide-white/[0.06]">{myTasks.map((t) => <li key={String(t._id)} className="flex justify-between gap-3 py-2.5 text-[14px]"><Link href={`/portal/tasks/${t._id}`} className="truncate hover:text-emerald-soft">{t.title}</Link><span className="shrink-0 text-[12.5px] text-paper/50">{t.assigned} people{t.dueAt ? ` · due ${fmtDate(t.dueAt)}` : ''}</span></li>)}</ul>
            </Card>
          )}
          <Card title="Announcements" actions={<Link href="/portal/announcements" className="text-[13px] font-semibold text-emerald-soft hover:underline">All</Link>}>
            {anns.length ? <ul className="space-y-4">{anns.map((a) => <li key={String(a._id)}><p className="text-[14px] font-semibold">{a.pinned && '📌 '}{a.title}</p><p className="mt-0.5 line-clamp-3 whitespace-pre-line text-[13.5px] text-paper/70">{a.body}</p><p className="mt-1 text-[12px] text-paper/40">{a.author} · {fmtDate(a.createdAt)}</p></li>)}</ul>
              : <p className="text-[14px] text-paper/55">No announcements yet.</p>}
          </Card>
        </div>
        <div className="space-y-5">
          <Card title="New for you">
            {notes.length ? <ul className="space-y-3">{notes.map((n) => <li key={String(n._id)}><Link href={n.href || '/portal'} className="block text-[13.5px] hover:text-emerald-soft"><span className="font-semibold">{n.title}</span>{n.body && <span className="block text-paper/60">{n.body}</span>}<span className="text-[12px] text-paper/35">{fmtDate(n.createdAt, true)}</span></Link></li>)}</ul>
              : <p className="text-[13.5px] text-paper/55">Nothing new.</p>}
          </Card>
          <Card title="I report to">
            {boss ? <Person m={boss} sub={boss.role} size={44} /> : <p className="text-[13.5px] text-paper/60">The programme team directly — there is no lead above you in the structure yet.</p>}
            <p className="mt-3 text-[12.5px] text-paper/45">Your reports and proposals go to this person first. <Link href="/portal/organization" className="text-emerald-soft underline">See my organisation</Link></p>
          </Card>
        </div>
      </div>
    </>
  );
}
