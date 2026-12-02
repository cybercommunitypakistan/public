// FILE: modules/ambassadors/admin/UnitDetail.tsx — one unit (province, city, institution, team): details, leadership, people, sub-units
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { can, requirePermission } from '@/lib/auth/guard';
import { db } from '@/lib/db';
import { Badge, Card, EmptyState, Field, LinkButton, PageHeader, Table, Td, inputCls } from '@/components/admin/ui';
import { DefList, Stat } from '@/components/admin/kit';
import ActionForm, { FieldError, SubmitButton } from '@/components/admin/ActionForm';
import ConfirmAction from '@/components/admin/ConfirmAction';
import { isId } from '@/lib/admin/result';
import { ACCESS_STATUSES, MEMBER_STATUSES, PROVINCES } from '../config';
import { Activity, Appointment, Member, OrgUnit, Task } from '../models';
import { getSettings, subtreeIds, unitOptions } from '../service';
import { archiveUnit, deleteUnit, saveUnit } from '../actions/structure';
import { Person, StatusBadge, UnitSelect } from '../components/ui';

export const metadata = { title: 'Unit' };

export default async function UnitDetail({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePermission('amb.view');
  const { id } = await params;
  if (!isId(id)) notFound();
  await db.connect();
  const u = await OrgUnit.findById(id).lean();
  if (!u) notFound();
  const tree = await subtreeIds([id]);
  const [settings, path, children, appts, members, total, tasks, acts, options] = await Promise.all([
    getSettings(), OrgUnit.find({ _id: { $in: u.ancestors } }).select('name ancestors').lean(), OrgUnit.find({ parent: id }).select('name type status').sort({ name: 1 }).lean(),
    Appointment.find({ unit: id, status: 'active' }).populate<{ designation: { name: string; isLead: boolean; order: number; capabilities: string[] } | null }>('designation', 'name isLead order capabilities')
      .populate<{ member: { _id: unknown; name: string; ambassadorId: string; photoKey: string | null; photoV: number; status: string } | null }>('member', 'name ambassadorId photoKey photoV status').lean(),
    Member.find({ units: id }).select('name ambassadorId photoKey photoV status points email').sort({ name: 1 }).limit(200).lean(),
    Member.countDocuments({ units: { $in: tree }, status: { $in: ACCESS_STATUSES } }), Task.countDocuments({ unit: { $in: tree }, status: 'open' }),
    Activity.aggregate<{ _id: null; n: number; reach: number }>([{ $match: { status: 'approved', unit: { $in: (await OrgUnit.find({ _id: { $in: tree } }).select('_id').lean()).map((x) => x._id) } } }, { $group: { _id: null, n: { $sum: 1 }, reach: { $sum: '$reach' } } }]),
    unitOptions(),
  ]);
  const manage = can(user, 'amb.structure');
  const typeLabel = new Map(settings.unitTypes);
  const crumbs = path.sort((a, b) => a.ancestors.length - b.ancestors.length);
  const leaders = appts.filter((a) => a.designation?.capabilities.length).sort((a, b) => (a.designation?.order ?? 0) - (b.designation?.order ?? 0));
  const roleOf = (mid: unknown) => appts.filter((a) => String(a.member?._id) === String(mid)).map((a) => `${a.acting ? 'Acting ' : ''}${a.designation?.name}`).join(', ');
  const inst = u.type === 'institution', meta = u.meta ?? {};
  const below = tree.filter((t) => t !== id);
  return (
    <>
      <PageHeader eyebrow={<span className="flex flex-wrap gap-1"><Link href="/admin/ambassadors/structure" className="hover:underline">Structure</Link>{crumbs.map((c) => <span key={String(c._id)}>› <Link href={`/admin/ambassadors/structure/${c._id}`} className="hover:underline">{c.name}</Link></span>)}</span>}
        title={u.name} description={`${typeLabel.get(u.type) ?? u.type}${u.code ? ` · ${u.code}` : ''}${u.objectives ? ` · ${u.objectives}` : ''}`}
        actions={<>{u.status === 'archived' && <Badge>Archived</Badge>}<LinkButton variant="secondary" href={`/admin/ambassadors/members?unit=${id}`}>All members here</LinkButton>
          {manage && <ConfirmAction action={archiveUnit.bind(null, id, u.status === 'active')} variant="secondary" confirm={u.status === 'active' ? 'Archive this unit? It disappears from lists but its history is kept.' : undefined}>{u.status === 'active' ? 'Archive' : 'Restore'}</ConfirmAction>}
          {manage && <ConfirmAction action={deleteUnit.bind(null, id)} confirm="Delete this unit for good? Only possible when it has no history." redirectTo="/admin/ambassadors/structure">Delete</ConfirmAction>}</>} />
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label={below.length ? 'Ambassadors (incl. below)' : 'Ambassadors'} value={total} />
        <Stat label="Units below" value={below.length} />
        <Stat label="Open tasks" value={tasks} />
        <Stat label="Verified activities" value={acts[0]?.n ?? 0} hint={acts[0]?.reach ? `${acts[0].reach} people reached` : undefined} />
      </div>
      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <Card title="Leadership" description="People holding a role with portal rights in this unit. Appoint from a member’s page.">
            {leaders.length ? <ul className="grid gap-3 sm:grid-cols-2">{leaders.map((a) => a.member && <li key={String(a._id)}><Person m={a.member} href={`/admin/ambassadors/members/${a.member._id}`} sub={`${a.acting ? 'Acting ' : ''}${a.designation?.name}`} /></li>)}</ul>
              : <p className="text-[14px] text-amber-200/90">Nobody leads this unit yet. Its members report to the closest lead above.</p>}
          </Card>
          <Card title={`People in this unit (${members.length}${members.length === 200 ? '+' : ''})`} padded={false}>
            {members.length ? <Table head={['Ambassador', 'Role here', 'Points', 'Status']}>{members.map((m) => (
              <tr key={String(m._id)}><Td><Person m={m} href={`/admin/ambassadors/members/${m._id}`} size={30} /></Td><Td className="text-[13px]">{roleOf(m._id) || '—'}</Td><Td>{m.points}</Td><Td><StatusBadge list={MEMBER_STATUSES} value={m.status} /></Td></tr>
            ))}</Table> : <div className="p-5"><EmptyState title="Nobody is placed directly in this unit" body="Use Members → select people → “Assign to unit”, or appoint someone from their page." /></div>}
          </Card>
          {children.length > 0 && (
            <Card title={`Units inside (${children.length})`}>
              <ul className="grid gap-x-6 gap-y-1.5 sm:grid-cols-2">{children.map((c) => <li key={String(c._id)} className="text-[14px]"><Link href={`/admin/ambassadors/structure/${c._id}`} className="hover:text-emerald-soft hover:underline">{c.name}</Link> <span className="text-[12px] text-paper/40">{typeLabel.get(c.type) ?? c.type}{c.status === 'archived' ? ' · archived' : ''}</span></li>)}</ul>
            </Card>
          )}
        </div>
        <div className="space-y-5">
          {inst && (
            <Card title="Institution">
              <DefList items={[['Type', meta.institutionType], ['Campus', meta.campus], ['City', [u.city, u.province].filter(Boolean).join(', ')], ['Address', meta.address],
                ['Website', meta.website ? <a key="w" href={meta.website} target="_blank" rel="noopener noreferrer nofollow" className="break-all text-emerald-soft hover:underline">{meta.website}</a> : null],
                ['Focal person', [meta.focalName, meta.focalEmail, meta.focalPhone].filter(Boolean).join(' · ')], ['Students', meta.students ? meta.students.toLocaleString() : null], ['MoU', meta.mou], ['Notes', meta.notes]]} />
            </Card>
          )}
          {manage && (
            <Card title="Edit">
              <ActionForm action={saveUnit} className="space-y-3">
                <input type="hidden" name="id" value={id} />
                <Field label="Name"><input name="name" required defaultValue={u.name} maxLength={140} className={inputCls} /><FieldError name="name" /></Field>
                <Field label="Type"><select name="type" defaultValue={u.type} className={inputCls}>{settings.unitTypes.map((t) => <option key={t[0]} value={t[0]}>{t[1]}</option>)}</select></Field>
                <Field label="Inside" hint="Changing this moves the unit with everything below it."><UnitSelect name="parent" units={options.filter((o) => !tree.includes(o.id))} value={String(u.parent ?? '')} empty="Top level" /></Field>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Province"><select name="province" defaultValue={u.province} className={inputCls}><option value="">—</option>{PROVINCES.map((p) => <option key={p}>{p}</option>)}</select></Field>
                  <Field label="City"><input name="city" defaultValue={u.city} maxLength={80} className={inputCls} /></Field>
                </div>
                <Field label="Short code (optional)"><input name="code" defaultValue={u.code} maxLength={20} className={inputCls} /></Field>
                <Field label="Objectives"><textarea name="objectives" rows={2} defaultValue={u.objectives} maxLength={1000} className={inputCls} /></Field>
                {inst && (<>
                  <div className="grid grid-cols-2 gap-3 border-t border-white/[0.07] pt-3">
                    <Field label="Institution type"><select name="institutionType" defaultValue={meta.institutionType ?? ''} className={inputCls}><option value="">—</option>{settings.institutionTypes.map((t) => <option key={t}>{t}</option>)}</select></Field>
                    <Field label="Campus"><input name="campus" defaultValue={meta.campus ?? ''} maxLength={120} className={inputCls} /></Field>
                  </div>
                  <Field label="Address"><input name="address" defaultValue={meta.address ?? ''} maxLength={300} className={inputCls} /></Field>
                  <Field label="Website"><input name="website" defaultValue={meta.website ?? ''} placeholder="https://" maxLength={200} className={inputCls} /><FieldError name="website" /></Field>
                  <Field label="Focal person"><input name="focalName" defaultValue={meta.focalName ?? ''} maxLength={80} className={inputCls} /></Field>
                  <div className="grid grid-cols-2 gap-3">
                    <Field label="Focal email"><input name="focalEmail" defaultValue={meta.focalEmail ?? ''} maxLength={254} className={inputCls} /><FieldError name="focalEmail" /></Field>
                    <Field label="Focal phone"><input name="focalPhone" defaultValue={meta.focalPhone ?? ''} maxLength={30} className={inputCls} /></Field>
                    <Field label="Students"><input name="students" type="number" min={0} defaultValue={meta.students ?? 0} className={inputCls} /></Field>
                    <Field label="MoU"><select name="mou" defaultValue={meta.mou ?? ''} className={inputCls}>{['', 'Not started', 'In discussion', 'Signed', 'Expired'].map((x) => <option key={x} value={x}>{x || '—'}</option>)}</select></Field>
                  </div>
                  <Field label="Notes"><textarea name="notes" rows={3} defaultValue={meta.notes ?? ''} maxLength={1500} className={inputCls} /></Field>
                </>)}
                <SubmitButton variant="secondary">Save</SubmitButton>
              </ActionForm>
            </Card>
          )}
        </div>
      </div>
    </>
  );
}
