// FILE: modules/ambassadors/admin/Institutions.tsx — universities, colleges and schools: coverage, focal persons, MoUs, import / export
import Link from 'next/link';
import { can, requirePermission } from '@/lib/auth/guard';
import { db } from '@/lib/db';
import { Badge, Card, EmptyState, Field, PageHeader, Table, Td, inputCls } from '@/components/admin/ui';
import { FilterBar, PAGE_SIZE, Pagination, Search, Select, Stat, pageOf } from '@/components/admin/kit';
import { CsvImport } from '@/components/admin/Bulk';
import ActionForm, { FieldError, SubmitButton } from '@/components/admin/ActionForm';
import { ACCESS_STATUSES } from '../config';
import { Appointment, Designation, Member, OrgUnit } from '../models';
import { getSettings, unitOptions } from '../service';
import { importInstitutions, saveUnit } from '../actions/structure';
import { UnitSelect } from '../components/ui';

export const metadata = { title: 'Institutions' };
const PATH = '/admin/ambassadors/institutions';
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export default async function Institutions({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requirePermission('amb.view');
  const sp = await searchParams;
  const page = pageOf(sp.page);
  await db.connect();
  const captainIds = (await Designation.find({ isLead: true, unitTypes: 'institution' }).select('_id').lean()).map((d) => d._id);
  const captains = await Appointment.find({ status: 'active', designation: { $in: captainIds } }).populate<{ member: { name: string } | null }>('member', 'name').select('unit member').lean();
  const withCaptain = captains.map((c) => c.unit);
  const f: Record<string, unknown> = { type: 'institution', status: sp.status === 'archived' ? 'archived' : 'active' };
  const q = (sp.q ?? '').trim().slice(0, 80);
  if (q) { const r = new RegExp(esc(q), 'i'); f.$or = [{ name: r }, { city: r }, { 'meta.focalName': r }]; }
  if (sp.province) f.province = sp.province.slice(0, 60);
  if (sp.mou) f['meta.mou'] = sp.mou.slice(0, 40);
  if (sp.kind) f['meta.institutionType'] = sp.kind.slice(0, 40);
  if (sp.captain === 'no') f._id = { $nin: withCaptain }; else if (sp.captain === 'yes') f._id = { $in: withCaptain };
  const [settings, rows, total, all, signed, counts, cities, provinces] = await Promise.all([
    getSettings(), OrgUnit.find(f).sort({ name: 1 }).skip((page - 1) * PAGE_SIZE).limit(PAGE_SIZE).lean(), OrgUnit.countDocuments(f),
    OrgUnit.countDocuments({ type: 'institution', status: 'active' }), OrgUnit.countDocuments({ type: 'institution', status: 'active', 'meta.mou': 'Signed' }),
    Member.aggregate<{ _id: unknown; n: number }>([{ $match: { status: { $in: ACCESS_STATUSES } } }, { $unwind: '$units' }, { $group: { _id: '$units', n: { $sum: 1 } } }]),
    unitOptions({ type: 'city' }), OrgUnit.distinct('province', { type: 'institution' }),
  ]);
  const n = new Map(counts.map((c) => [String(c._id), c.n]));
  const activeCaptains = await OrgUnit.countDocuments({ type: 'institution', status: 'active', _id: { $in: withCaptain } });
  const manage = can(user, 'amb.structure');
  return (
    <>
      <PageHeader eyebrow="Ambassador programme" title="Institutions" description="Every university, college and school the programme works with. Each one is a unit in the structure, so it has its own team, captain, tasks and reports."
        actions={<a href="/api/amb/export?what=institutions" className="rounded-lg border border-white/12 px-3.5 py-2 text-[13.5px] font-semibold hover:bg-white/[0.06]">Export CSV</a>} />
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Institutions" value={all} />
        <Stat label="With a campus lead" value={activeCaptains} href={`${PATH}?captain=yes`} />
        <Stat label="Without a campus lead" value={all - activeCaptains} href={`${PATH}?captain=no`} tone={all - activeCaptains ? 'warn' : undefined} />
        <Stat label="MoU signed" value={signed} href={`${PATH}?mou=Signed`} />
      </div>
      <FilterBar reset={PATH}>
        <Search defaultValue={sp.q} placeholder="Name, city or focal person" />
        <Select name="province" label="Province" value={sp.province} options={provinces.filter(Boolean).sort()} />
        <Select name="kind" label="Type" value={sp.kind} options={settings.institutionTypes} />
        <Select name="mou" label="MoU" value={sp.mou} options={['Not started', 'In discussion', 'Signed', 'Expired']} />
        <Select name="captain" label="Campus lead" value={sp.captain} options={[['yes', 'Has one'], ['no', 'Missing']]} />
        <Select name="status" label="Show" value={sp.status} options={[['archived', 'Archived']]} />
      </FilterBar>
      <Card padded={false}>
        {rows.length ? (
          <Table head={['Institution', 'City', 'Campus lead', 'Ambassadors', 'Focal person', 'MoU']}>
            {rows.map((u) => { const cap = captains.filter((c) => String(c.unit) === String(u._id)).map((c) => c.member?.name).join(', '); return (
              <tr key={String(u._id)} className="hover:bg-white/[0.03]">
                <Td><Link href={`/admin/ambassadors/structure/${u._id}`} className="font-medium text-paper hover:text-emerald-soft">{u.name}</Link><span className="block text-[12px] text-paper/45">{[u.meta?.institutionType, u.meta?.campus].filter(Boolean).join(' · ')}</span></Td>
                <Td>{u.city || '—'}<span className="block text-[12px] text-paper/45">{u.province}</span></Td>
                <Td>{cap || <span className="text-amber-200/80">None</span>}</Td>
                <Td className="font-semibold">{n.get(String(u._id)) ?? 0}</Td>
                <Td className="text-[13px]">{u.meta?.focalName || '—'}<span className="block text-[12px] text-paper/45">{u.meta?.focalEmail}</span></Td>
                <Td>{u.meta?.mou ? <Badge tone={u.meta.mou === 'Signed' ? 'green' : u.meta.mou === 'Expired' ? 'red' : 'amber'}>{u.meta.mou}</Badge> : <span className="text-paper/30">—</span>}</Td>
              </tr>); })}
          </Table>
        ) : <div className="p-5"><EmptyState title={Object.keys(sp).length ? 'Nothing matches these filters' : 'No institutions yet'} body="Add one below or import your list from a sheet." /></div>}
        <Pagination page={page} pages={Math.ceil(total / PAGE_SIZE)} total={total} params={sp} path={PATH} />
      </Card>
      {manage && (
        <div className="mt-5 grid gap-5 lg:grid-cols-2">
          <Card title="Add an institution">
            <ActionForm action={saveUnit} className="space-y-3">
              <input type="hidden" name="type" value="institution" />
              <Field label="Name"><input name="name" required maxLength={140} className={inputCls} /><FieldError name="name" /></Field>
              <Field label="City" hint="Cities are added under Structure."><UnitSelect name="parent" units={cities} required label="City" /><FieldError name="parent" /></Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Type"><select name="institutionType" className={inputCls}>{settings.institutionTypes.map((t) => <option key={t}>{t}</option>)}</select></Field>
                <Field label="Campus (optional)"><input name="campus" maxLength={120} className={inputCls} /></Field>
              </div>
              <p className="text-[12.5px] text-paper/45">Focal person, MoU and the rest can be filled in on the next page.</p>
              <SubmitButton>Add institution</SubmitButton>
            </ActionForm>
          </Card>
          <Card title="Import institutions" description="Cities and provinces in the file are created when they don’t exist yet. A name that already exists in the same city is updated, not duplicated.">
            <CsvImport action={importInstitutions} columns={['name', 'type', 'city', 'province', 'campus', 'address', 'website', 'focal person', 'focal email', 'focal phone', 'students', 'mou', 'notes']} sampleHref="/api/amb/export?what=sample-institutions" hint="Only name and city are required." />
          </Card>
        </div>
      )}
    </>
  );
}
