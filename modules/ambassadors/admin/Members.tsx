// FILE: modules/ambassadors/admin/Members.tsx — every ambassador: search, filter, bulk actions, CSV import / export
import { can, requirePermission } from '@/lib/auth/guard';
import { db } from '@/lib/db';
import { Card, EmptyState, LinkButton, PageHeader, Table, Td, fmtDate } from '@/components/admin/ui';
import { FilterBar, PAGE_SIZE, Pagination, Search, Select, pageOf } from '@/components/admin/kit';
import { BulkForm, CsvImport, RowCheck } from '@/components/admin/Bulk';
import { MEMBER_STATUSES } from '../config';
import { Appointment, Designation, Member } from '../models';
import { memberFilter } from '../query';
import { unitOptions } from '../service';
import { importMembers, membersBulk } from '../actions/people';
import { Person, SecureHerTag, StatusBadge, UnitSelect } from '../components/ui';

export const metadata = { title: 'Members' };
const PATH = '/admin/ambassadors/members';

export default async function Members({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requirePermission('amb.view');
  const sp = await searchParams;
  const page = pageOf(sp.page);
  await db.connect();
  const filter = await memberFilter(sp);
  const [rows, total, units, desigs] = await Promise.all([
    Member.find(filter).sort(sp.sort === 'points' ? { points: -1 } : sp.sort === 'name' ? { name: 1 } : { createdAt: -1 }).skip((page - 1) * PAGE_SIZE).limit(PAGE_SIZE).lean(),
    Member.countDocuments(filter), unitOptions(), Designation.find().sort({ order: 1 }).select('name').lean(),
  ]);
  const appts = await Appointment.find({ member: { $in: rows.map((r) => r._id) }, status: 'active' }).sort({ primary: -1 }).populate<{ designation: { name: string } | null }>('designation', 'name').populate<{ unit: { name: string } | null }>('unit', 'name').lean();
  const role = (id: unknown) => appts.filter((a) => String(a.member) === String(id));
  const manage = can(user, 'amb.members');
  const qs = new URLSearchParams(Object.entries(sp).filter(([k, v]) => v && k !== 'page') as [string, string][]).toString();
  return (
    <>
      <PageHeader eyebrow="Ambassador programme" title="Members" description="Every ambassador has one permanent ID. It never changes and is never given to anyone else, whatever happens to their role."
        actions={<>
          <a href={`/api/amb/export?what=members${qs ? `&${qs}` : ''}`} className="rounded-lg border border-white/12 px-3.5 py-2 text-[13.5px] font-semibold hover:bg-white/[0.06]">Export CSV</a>
          {manage && <LinkButton href={`${PATH}/new`}>Add ambassador</LinkButton>}
        </>} />
      <FilterBar reset={PATH}>
        <Search defaultValue={sp.q} placeholder="Name, email, ID, city or institution" />
        <Select name="status" label="Status" value={sp.status} options={MEMBER_STATUSES.map((s) => [s[0], s[1]] as [string, string])} />
        <Select name="unit" label="Unit" value={sp.unit} options={[['none', 'Not assigned'], ...units.map((u) => [u.id, u.label] as [string, string])]} className="max-w-[230px]" />
        <Select name="designation" label="Designation" value={sp.designation} options={desigs.map((d) => [String(d._id), d.name] as [string, string])} className="max-w-[210px]" />
        <Select name="wing" label="Wing" value={sp.wing} options={[['secureher', 'SecureHer']]} />
        <Select name="sort" label="Sort" value={sp.sort} options={[['name', 'Name A–Z'], ['points', 'Most points']]} />
        {sp.profile && <input type="hidden" name="profile" value={sp.profile} />}
      </FilterBar>
      {sp.profile === 'incomplete' && <p className="mb-3 text-[13px] text-paper/60">Showing accounts that never completed their profile.</p>}
      <Card padded={false}>
        {rows.length ? (
          <BulkForm action={membersBulk}
            actions={manage ? [['assign', 'Assign to unit (as Ambassador)'], ['status:active', 'Set active'], ['status:inactive', 'Set inactive'], ['status:suspended', 'Suspend', 'Suspend {n} member(s)? They are signed out and can’t use the portal.'], ['status:alumni', 'Move to alumni', 'Move {n} member(s) to alumni? Their positions end and portal access closes.'],
              ['secureher:on', 'Add to SecureHer'], ['secureher:off', 'Remove from SecureHer'], ['resend', 'Reset password + email it', 'Reset the password of {n} member(s)?']] : []}
            extra={manage ? <UnitSelect units={units} empty="Unit (for “assign”)…" className="!w-auto max-w-[240px] !py-1.5 text-[13px]" /> : null}>
            <Table head={['', 'Ambassador', 'Role', 'Where', 'Points', 'Status', 'Joined']}>
              {rows.map((m) => (
                <tr key={String(m._id)} className="hover:bg-white/[0.03]">
                  <Td className="w-8"><RowCheck id={String(m._id)} label={m.name} /></Td>
                  <Td><Person m={m} href={`${PATH}/${m._id}`} sub={<><span className="font-mono">{m.ambassadorId}</span> · {m.email}</>} /></Td>
                  <Td>{role(m._id).length ? role(m._id).slice(0, 2).map((a) => <span key={String(a._id)} className="block text-[13px]">{a.acting ? 'Acting ' : ''}{a.designation?.name}<span className="text-paper/45"> · {a.unit?.name}</span></span>) : <span className="text-amber-200/80">Not assigned</span>}{role(m._id).length > 2 && <span className="text-[12px] text-paper/40">+{role(m._id).length - 2} more</span>}</Td>
                  <Td>{m.city || '—'}<span className="block max-w-[200px] truncate text-[12px] text-paper/45">{m.institutionName}</span></Td>
                  <Td className="font-semibold">{m.points}</Td>
                  <Td><StatusBadge list={MEMBER_STATUSES} value={m.status} />{m.secureHer && <span className="mt-1 block"><SecureHerTag /></span>}{!m.profileCompletedAt && <span className="mt-1 block text-[11.5px] text-paper/40">profile not completed</span>}</Td>
                  <Td className="whitespace-nowrap text-paper/60">{fmtDate(m.joinedAt)}</Td>
                </tr>
              ))}
            </Table>
          </BulkForm>
        ) : <div className="p-5"><EmptyState title={qs ? 'Nobody matches these filters' : 'No ambassadors yet'} body="Approve applications, add an ambassador by hand, or import a sheet below." action={manage ? <LinkButton href={`${PATH}/new`}>Add ambassador</LinkButton> : undefined} /></div>}
        <Pagination page={page} pages={Math.ceil(total / PAGE_SIZE)} total={total} params={sp} path={PATH} />
      </Card>
      {manage && (
        <Card title="Import members from a sheet" description="Creates an account for every row, gives each a permanent ID and emails their sign-in details. Up to 150 rows per file." className="mt-5">
          <CsvImport action={importMembers} columns={['name', 'email', 'phone', 'city', 'province', 'institution', 'designation', 'unit', 'secureher']} sampleHref="/api/amb/export?what=sample-members"
            hint="“designation” and “unit” must match the names in this system exactly; leave them empty to assign later." buttonLabel="Create" />
        </Card>
      )}
    </>
  );
}
