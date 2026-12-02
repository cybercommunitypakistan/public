// FILE: modules/ambassadors/admin/Overview.tsx — programme dashboard: numbers, gaps, what needs attention
import Link from 'next/link';
import { can, requirePermission } from '@/lib/auth/guard';
import { db } from '@/lib/db';
import { Card, EmptyState, LinkButton, PageHeader, fmtDate } from '@/components/admin/ui';
import { Notice, Stat } from '@/components/admin/kit';
import ConfirmAction from '@/components/admin/ConfirmAction';
import { ACCESS_STATUSES } from '../config';
import { Activity, Application, Appointment, Designation, Member, MemberNote, OrgUnit, Proposal, Report, TaskWork } from '../models';
import { applicationsOpen, getSettings } from '../service';
import { setApplicationsOpen } from '../actions/structure';
import { Person } from '../components/ui';

export const metadata = { title: 'Ambassador programme' };

export default async function Overview() {
  const user = await requirePermission('amb.view');
  await db.connect();
  const settings = await getSettings();
  const active = { status: { $in: ACCESS_STATUSES } };
  const [members, onboarding, noUnit, secureHer, appsWaiting, pendingAct, pendingWork, pendingProp, unreadReports, extensions, units, leadDesigs, top, byProvince, recs, recent] = await Promise.all([
    Member.countDocuments(active), Member.countDocuments({ ...active, profileCompletedAt: null }), Member.countDocuments({ ...active, primaryUnit: null }), Member.countDocuments({ ...active, secureHer: true }),
    Application.countDocuments({ status: { $in: ['new', 'review', 'shortlisted'] } }),
    Activity.countDocuments({ status: 'pending' }), TaskWork.countDocuments({ status: 'submitted' }), Proposal.countDocuments({ status: 'submitted' }), Report.countDocuments({ status: 'submitted' }),
    TaskWork.countDocuments({ 'extension.status': 'asked' }),
    OrgUnit.find({ status: 'active' }).select('name type').lean(), Designation.find({ isLead: true, active: true, wing: 'ccp' }).select('unitTypes name').lean(),
    Member.find({ ...active, points: { $gt: 0 } }).sort({ points: -1 }).limit(6).select('name ambassadorId photoKey photoV points').lean(),
    Member.aggregate<{ _id: string; n: number }>([{ $match: active }, { $group: { _id: '$province', n: { $sum: 1 } } }, { $sort: { n: -1 } }, { $limit: 8 }]),
    MemberNote.find({ kind: 'recommendation' }).sort({ createdAt: -1 }).limit(4).populate<{ member: { _id: unknown; name: string; ambassadorId: string } | null }>('member', 'name ambassadorId').lean(),
    Activity.find({ status: 'approved' }).sort({ reviewedAt: -1 }).limit(5).populate<{ member: { name: string } | null }>('member', 'name').select('title type reach member reviewedAt').lean(),
  ]);
  const led = new Set((await Appointment.distinct('unit', { status: 'active', acting: false, designation: { $in: leadDesigs.map((d) => d._id) } })).map(String));
  const leadTypes = new Set(leadDesigs.flatMap((d) => d.unitTypes));
  const leaderless = units.filter((u) => leadTypes.has(u.type) && !led.has(String(u._id)));
  const queue = pendingAct + pendingWork + pendingProp + unreadReports;
  const open = applicationsOpen(settings);
  const max = Math.max(1, ...byProvince.map((p) => p.n));

  return (
    <>
      <PageHeader eyebrow="Ambassador programme" title="Overview" description="Who is in the programme, where the structure has gaps and what is waiting for a decision."
        actions={<>{can(user, 'amb.members') && <LinkButton href="/admin/ambassadors/members/new">Add ambassador</LinkButton>}</>} />
      {!units.length && <div className="mb-5"><Notice tone="warn">The structure is empty. Run <code>pnpm amb:seed</code> once to create the designations and the national unit, or add units under <Link href="/admin/ambassadors/structure" className="underline">Structure</Link>.</Notice></div>}

      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Active ambassadors" value={members} hint={`${secureHer} in SecureHer`} href="/admin/ambassadors/members" />
        <Stat label="Applications waiting" value={appsWaiting} href="/admin/ambassadors/applications" tone={appsWaiting ? 'warn' : undefined} hint={open ? 'Recruitment is open' : 'Recruitment is closed'} />
        <Stat label="Waiting for review" value={queue} hint={`${pendingWork} tasks · ${pendingAct} activities · ${unreadReports} reports · ${pendingProp} proposals`} href="/admin/ambassadors/work?tab=review" tone={queue ? 'warn' : undefined} />
        <Stat label="Units" value={units.length} hint={`${units.filter((u) => u.type === 'institution').length} institutions · ${units.filter((u) => u.type === 'city').length} cities`} href="/admin/ambassadors/structure" />
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <Card title="Needs attention">
            <ul className="divide-y divide-white/[0.06] text-[14px]">
              {[
                [leaderless.length, `unit${leaderless.length === 1 ? '' : 's'} without a lead`, '/admin/ambassadors/structure?gaps=1', leaderless.slice(0, 4).map((u) => u.name).join(', ')],
                [noUnit, `ambassador${noUnit === 1 ? '' : 's'} not assigned to any unit`, '/admin/ambassadors/members?unit=none', 'They have no manager and receive no team tasks.'],
                [onboarding, `account${onboarding === 1 ? '' : 's'} that never completed their profile`, '/admin/ambassadors/members?profile=incomplete', 'You can send them a fresh password from the list.'],
                [extensions, `deadline extension request${extensions === 1 ? '' : 's'}`, '/admin/ambassadors/work?tab=review', ''],
              ].filter((r) => r[0]).map(([n, label, href, hint]) => (
                <li key={String(label)} className="flex items-center justify-between gap-4 py-2.5">
                  <span><span className="font-semibold text-amber-200">{n}</span> {label}{hint ? <span className="block text-[12.5px] text-paper/45">{hint}</span> : null}</span>
                  <Link href={String(href)} className="shrink-0 text-[13px] font-semibold text-emerald-soft hover:underline">Open</Link>
                </li>
              ))}
              {!leaderless.length && !noUnit && !onboarding && !extensions && <li className="py-2.5 text-paper/55">Nothing right now. Every unit has a lead and everyone is assigned.</li>}
            </ul>
          </Card>
          <Card title="Recommendations from leaders" description="Leaders can recommend members for awards or promotion. You decide — nothing is promoted automatically.">
            {recs.length ? <ul className="space-y-3 text-[13.5px]">{recs.map((r) => (
              <li key={String(r._id)}><Link href={`/admin/ambassadors/members/${r.member?._id}`} className="font-semibold text-paper hover:text-emerald-soft">{r.member?.name ?? 'Removed member'}</Link> <span className="text-paper/45">· by {r.by} · {fmtDate(r.createdAt)}</span><p className="mt-0.5 line-clamp-2 text-paper/70">{r.text}</p></li>
            ))}</ul> : <p className="text-[13.5px] text-paper/50">No recommendations yet.</p>}
          </Card>
          <Card title="Recently verified activities" actions={<a href="/api/amb/export?what=activities" className="text-[13px] font-semibold text-emerald-soft hover:underline">Export all</a>}>
            {recent.length ? <ul className="divide-y divide-white/[0.06] text-[13.5px]">{recent.map((a) => (
              <li key={String(a._id)} className="flex justify-between gap-3 py-2"><span className="min-w-0 truncate"><span className="text-paper">{a.title}</span> <span className="text-paper/45">· {a.member?.name} · {a.type}</span></span><span className="shrink-0 text-paper/45">{a.reach ? `${a.reach} reached` : ''}</span></li>
            ))}</ul> : <EmptyState title="No verified activities yet" body="Activities appear here after a leader or the programme team verifies them." />}
          </Card>
        </div>
        <div className="space-y-5">
          <Card title="Recruitment">
            <p className="text-[14px]">{open ? <>The public form at <a href="/ambassadors/apply" target="_blank" className="text-emerald-soft underline">/ambassadors/apply</a> is <b className="text-emerald-soft">open</b>{settings.closesAt ? ` until ${fmtDate(settings.closesAt)}` : ''}.</> : <>The public form is <b>closed</b>. Visitors see your “closed” message.</>}</p>
            {can(user, 'amb.applications') && <div className="mt-3"><ConfirmAction action={setApplicationsOpen.bind(null, !open)} variant={open ? 'danger' : 'primary'} confirm={open ? 'Close applications? The public form will stop accepting entries.' : 'Open applications to the public?'}>{open ? 'Close applications' : 'Open applications'}</ConfirmAction></div>}
          </Card>
          <Card title="Where ambassadors are">
            {byProvince.length ? <ul className="space-y-2.5">{byProvince.map((p) => (
              <li key={p._id || 'none'} className="text-[13px]"><div className="flex justify-between"><span className="text-paper/75">{p._id || 'Province not set'}</span><span className="font-semibold">{p.n}</span></div>
                <div className="mt-1 h-1.5 rounded-full bg-white/[0.07]"><div className="h-full rounded-full bg-emerald" style={{ width: `${(p.n / max) * 100}%` }} /></div></li>
            ))}</ul> : <p className="text-[13.5px] text-paper/50">No ambassadors yet.</p>}
          </Card>
          <Card title="Most points" description="Points come only from verified work." actions={<Link href="/admin/ambassadors/recognition" className="text-[13px] font-semibold text-emerald-soft hover:underline">All</Link>}>
            {top.length ? <ul className="space-y-2.5">{top.map((m) => <li key={String(m._id)} className="flex items-center justify-between gap-3"><Person m={m} href={`/admin/ambassadors/members/${m._id}`} size={30} /><span className="text-[13.5px] font-semibold">{m.points}</span></li>)}</ul> : <p className="text-[13.5px] text-paper/50">Nobody has points yet.</p>}
          </Card>
        </div>
      </div>
    </>
  );
}
