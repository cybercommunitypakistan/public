// FILE: modules/ambassadors/portal/Team.tsx — leaders: everyone in my area, assign tasks, post announcements
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Card, EmptyState, Field, PageHeader, Table, Td, inputCls } from '@/components/admin/ui';
import { FilterBar, PAGE_SIZE, Pagination, Search, Select, Stat, pageOf } from '@/components/admin/kit';
import ActionForm, { FieldError, SubmitButton } from '@/components/admin/ActionForm';
import { isId } from '@/lib/admin/result';
import { ACCESS_STATUSES, MEMBER_STATUSES } from '../config';
import { requireMe, scopeFilter, scopeUnits } from '../access';
import { Activity, Appointment, Member, OrgUnit, TaskWork } from '../models';
import { leaderAnnounce, leaderTask } from '../actions/portal';
import { Person, SecureHerTag, StatusBadge, UnitSelect } from '../components/ui';

export const metadata = { title: 'Team' };
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export default async function Team({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const me = await requireMe();
  if (!me.caps.has('team.view')) notFound();
  const sp = await searchParams;
  const page = pageOf(sp.page);
  const scope = await scopeFilter('team.view');
  const and: Record<string, unknown>[] = [scope, { status: sp.status && MEMBER_STATUSES.some((s) => s[0] === sp.status) ? sp.status : { $in: ACCESS_STATUSES } }];
  const q = (sp.q ?? '').trim().slice(0, 80);
  if (q) { const r = new RegExp(esc(q), 'i'); and.push({ $or: [{ name: r }, { ambassadorId: r }, { institutionName: r }, { city: r }] }); }
  const s = await scopeUnits('team.view');
  const allowed = [...s.all, ...s.secureHer];
  if (isId(sp.unit) && allowed.includes(sp.unit)) and.push({ units: { $in: [sp.unit, ...(await OrgUnit.find({ ancestors: sp.unit }).select('_id').lean()).map((u) => u._id)] } });
  const [rows, total, units, everyone] = await Promise.all([
    Member.find({ $and: and }).sort({ name: 1 }).skip((page - 1) * PAGE_SIZE).limit(PAGE_SIZE).select('name ambassadorId photoKey photoV status points city institutionName secureHer lastSeenAt profileCompletedAt').lean(),
    Member.countDocuments({ $and: and }), OrgUnit.find({ _id: { $in: allowed }, status: 'active' }).select('name ancestors').lean(),
    Member.find({ $and: [scope, { status: { $in: ACCESS_STATUSES } }] }).select('_id lastSeenAt').lean(),
  ]);
  const ids = everyone.map((m) => m._id);
  const [appts, openWork, verified] = await Promise.all([
    Appointment.find({ member: { $in: rows.map((r) => r._id) }, status: 'active' }).sort({ primary: -1 }).populate<{ designation: { name: string } | null }>('designation', 'name').populate<{ unit: { name: string } | null }>('unit', 'name').lean(),
    TaskWork.countDocuments({ member: { $in: ids }, status: { $in: ['todo', 'changes'] } }), Activity.countDocuments({ member: { $in: ids }, status: 'approved', date: { $gt: new Date(Date.now() - 30 * 864e5) } }),
  ]);
  const role = (id: unknown) => appts.find((a) => String(a.member) === String(id));
  const quiet = everyone.filter((m) => !m.lastSeenAt || Date.now() - m.lastSeenAt.getTime() > 21 * 864e5).length;
  const names = new Map(units.map((u) => [String(u._id), u.name]));
  const unitOpts = units.map((u) => ({ id: String(u._id), label: [...u.ancestors.map((a) => names.get(String(a))).filter(Boolean), u.name].join(' › ') })).sort((a, b) => a.label.localeCompare(b.label));
  return (
    <>
      <PageHeader eyebrow="My team" title="Team" description={`Everyone in your area: ${me.appts.filter((a) => a.designation.capabilities.includes('team.view')).map((a) => a.unit.name).join(', ')} and the units below.`} />
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Active members" value={everyone.length} /><Stat label="Open tasks across the team" value={openWork} /><Stat label="Verified activities, last 30 days" value={verified} />
        <Stat label="Not seen for 3 weeks" value={quiet} tone={quiet ? 'warn' : undefined} hint="worth a message" />
      </div>
      <div className="grid gap-5 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <FilterBar reset="/portal/team">
            <Search defaultValue={sp.q} placeholder="Name, ID, city or institution" />
            {unitOpts.length > 1 && <Select name="unit" label="Unit" value={sp.unit} options={unitOpts.map((u) => [u.id, u.label] as [string, string])} className="max-w-[220px]" />}
            <Select name="status" label="Status" value={sp.status} options={MEMBER_STATUSES.map((x) => [x[0], x[1]] as [string, string])} />
          </FilterBar>
          <Card padded={false}>
            {rows.length ? <Table head={['Member', 'Role', 'Points', 'Last seen', 'Status']}>{rows.map((m) => { const r = role(m._id); return (
              <tr key={String(m._id)} className="hover:bg-white/[0.03]">
                <Td><Person m={m} href={`/portal/team/${m._id}`} size={32} /></Td>
                <Td className="text-[13px]">{r ? <>{r.designation?.name}<span className="block text-[12px] text-paper/45">{r.unit?.name}</span></> : '—'}</Td>
                <Td className="font-semibold">{m.points}</Td>
                <Td className="whitespace-nowrap text-[12.5px] text-paper/55">{m.lastSeenAt ? new Date(m.lastSeenAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'Asia/Karachi' }) : 'never'}</Td>
                <Td><StatusBadge list={MEMBER_STATUSES} value={m.status} />{m.secureHer && <span className="mt-1 block"><SecureHerTag /></span>}</Td>
              </tr>); })}</Table> : <div className="p-5"><EmptyState title={q || sp.unit || sp.status ? 'Nobody matches' : 'Nobody in your area yet'} body="Members appear here when the programme team places them in your unit or a unit below it." /></div>}
            <Pagination page={page} pages={Math.ceil(total / PAGE_SIZE)} total={total} params={sp} path="/portal/team" />
          </Card>
        </div>
        <div className="space-y-5">
          {me.caps.has('task.assign') && (
            <Card title="Assign a task" description="Goes to every active member of the unit you choose, including the units below it.">
              <ActionForm action={leaderTask} className="space-y-3">
                <Field label="Title"><input name="title" required maxLength={160} className={inputCls} /><FieldError name="title" /></Field>
                <Field label="What needs to be done"><textarea name="description" rows={3} maxLength={4000} className={inputCls} /></Field>
                <Field label="For"><UnitSelect units={unitOpts} required empty="Choose a unit…" value={unitOpts.length === 1 ? unitOpts[0].id : undefined} /></Field>
                <div className="grid grid-cols-3 gap-2">
                  <Field label="Due"><input name="dueAt" type="date" className={inputCls} /><FieldError name="dueAt" /></Field>
                  <Field label="Priority"><select name="priority" defaultValue="normal" className={inputCls}><option value="low">Low</option><option value="normal">Normal</option><option value="high">High</option></select></Field>
                  <Field label="Points"><input name="points" type="number" min={0} max={50} defaultValue={10} className={inputCls} /></Field>
                </div>
                <label className="flex items-center gap-2 text-[13.5px]"><input type="checkbox" name="needsEvidence" defaultChecked /> Proof is required</label>
                <p className="text-[12px] text-paper/45">To give it to one person only, open their page from the list.</p>
                <SubmitButton pendingText="Sending…">Assign</SubmitButton>
              </ActionForm>
            </Card>
          )}
          {me.caps.has('announce') && (
            <Card title="Post an announcement">
              <ActionForm action={leaderAnnounce} resetOnSuccess className="space-y-3">
                <Field label="Title"><input name="title" required maxLength={160} className={inputCls} /></Field>
                <Field label="Message"><textarea name="body" rows={3} required maxLength={3000} className={inputCls} /></Field>
                <Field label="To"><UnitSelect units={unitOpts} required empty="Choose a unit…" value={unitOpts.length === 1 ? unitOpts[0].id : undefined} /></Field>
                <SubmitButton variant="secondary" pendingText="Posting…">Post</SubmitButton>
              </ActionForm>
            </Card>
          )}
          <p className="text-[12.5px] leading-relaxed text-paper/45">You can see and act only on people inside your own area. Appointments, transfers, suspensions and awards are decided by the programme team — use “Recommend” on a member’s page. <Link href="/portal/review" className="text-emerald-soft underline">Open the review queue</Link></p>
        </div>
      </div>
    </>
  );
}
