// FILE: modules/ambassadors/admin/Structure.tsx — the organisation as a tree: country → provinces → cities → campuses / teams
import Link from 'next/link';
import { can, requirePermission } from '@/lib/auth/guard';
import { db } from '@/lib/db';
import { Badge, Card, EmptyState, Field, PageHeader, inputCls } from '@/components/admin/ui';
import { Notice } from '@/components/admin/kit';
import ActionForm, { FieldError, SubmitButton } from '@/components/admin/ActionForm';
import { ACCESS_STATUSES } from '../config';
import { Appointment, Designation, Member, OrgUnit, type IOrgUnit } from '../models';
import { getSettings, unitOptions } from '../service';
import { saveUnit } from '../actions/structure';
import { UnitSelect } from '../components/ui';

export const metadata = { title: 'Structure' };
type Node = Pick<IOrgUnit, '_id' | 'name' | 'type' | 'parent' | 'ancestors' | 'status'> & { children: Node[]; own: number; total: number; lead: string; needsLead: boolean };

export default async function Structure({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requirePermission('amb.view');
  const sp = await searchParams;
  await db.connect();
  const [settings, units, counts, leadDesigs, options] = await Promise.all([
    getSettings(), OrgUnit.find(sp.archived ? {} : { status: 'active' }).select('name type parent ancestors status').sort({ name: 1 }).lean(),
    Member.aggregate<{ _id: unknown; n: number }>([{ $match: { status: { $in: ACCESS_STATUSES } } }, { $group: { _id: '$primaryUnit', n: { $sum: 1 } } }]),
    Designation.find({ isLead: true, active: true }).select('unitTypes wing').lean(), unitOptions(),
  ]);
  const leads = await Appointment.find({ status: 'active', designation: { $in: leadDesigs.filter((d) => d.wing === 'ccp').map((d) => d._id) } }).populate<{ member: { name: string } | null }>('member', 'name').select('unit member acting').lean();
  const leadTypes = new Set(leadDesigs.filter((d) => d.wing === 'ccp').flatMap((d) => d.unitTypes));
  const typeLabel = new Map(settings.unitTypes);
  const own = new Map(counts.map((c) => [String(c._id), c.n]));
  const nodes = new Map<string, Node>(units.map((u) => {
    const l = leads.filter((x) => String(x.unit) === String(u._id));
    return [String(u._id), { ...u, children: [], own: own.get(String(u._id)) ?? 0, total: 0, lead: l.map((x) => `${x.member?.name ?? '?'}${x.acting ? ' (acting)' : ''}`).join(', '), needsLead: leadTypes.has(u.type) && !l.some((x) => !x.acting) }];
  }));
  const roots: Node[] = [];
  for (const n of nodes.values()) (n.parent && nodes.get(String(n.parent)) ? nodes.get(String(n.parent))!.children : roots).push(n);
  const sum = (n: Node): number => (n.total = n.own + n.children.reduce((a, c) => a + sum(c), 0));
  roots.forEach(sum);
  const gaps = [...nodes.values()].filter((n) => n.needsLead && n.status === 'active');
  const manage = can(user, 'amb.structure');

  const Row = ({ n, depth }: { n: Node; depth: number }) => {
    const line = (
      <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1">
        <Link href={`/admin/ambassadors/structure/${n._id}`} className="font-medium text-paper hover:text-emerald-soft">{n.name}</Link>
        <span className="text-[11.5px] uppercase tracking-wide text-paper/40">{typeLabel.get(n.type) ?? n.type}</span>
        {n.status === 'archived' && <Badge>Archived</Badge>}
        <span className="ml-auto flex items-center gap-3 text-[12.5px] text-paper/55">
          {n.lead ? <span className="max-w-[220px] truncate">Lead: <span className="text-paper/80">{n.lead}</span></span> : n.needsLead ? <span className="text-amber-200/90">No lead</span> : null}
          <span title="Ambassadors in this unit and everything below it" className="w-14 text-right font-semibold text-paper/80">{n.total}</span>
        </span>
      </span>
    );
    if (!n.children.length) return <div className="flex items-center gap-2 border-t border-white/[0.05] py-2 pr-4" style={{ paddingLeft: 16 + depth * 22 + 18 }}>{line}</div>;
    return (
      <details open={depth < 2 || Boolean(sp.gaps)} className="group/t">
        <summary className="flex cursor-pointer list-none items-center gap-2 border-t border-white/[0.05] py-2 pr-4 hover:bg-white/[0.02]" style={{ paddingLeft: 16 + depth * 22 }}>
          <span aria-hidden className="w-[10px] text-[10px] text-paper/40 group-open/t:rotate-90">▶</span>{line}
        </summary>
        {n.children.map((c) => <Row key={String(c._id)} n={c} depth={depth + 1} />)}
      </details>
    );
  };

  return (
    <>
      <PageHeader eyebrow="Ambassador programme" title="Structure" description="The organisation is a tree you can reshape at any time: add a province, a city, a campus, a department or a project team — no code changes."
        actions={<Link href={sp.archived ? '/admin/ambassadors/structure' : '/admin/ambassadors/structure?archived=1'} className="text-[13px] text-paper/55 hover:text-paper">{sp.archived ? 'Hide archived' : 'Show archived'}</Link>} />
      {gaps.length > 0 && <Notice tone="warn"><b>{gaps.length}</b> unit{gaps.length === 1 ? ' has' : 's have'} no lead: {gaps.slice(0, 8).map((g, i) => <span key={String(g._id)}>{i ? ', ' : ''}<Link href={`/admin/ambassadors/structure/${g._id}`} className="underline">{g.name}</Link></span>)}{gaps.length > 8 ? '…' : ''}. Members there report to the next lead above.</Notice>}
      <div className="grid gap-5 lg:grid-cols-3">
        <Card padded={false} className="lg:col-span-2">
          <div className="flex justify-between px-4 py-2.5 text-[11.5px] font-semibold uppercase tracking-wide text-paper/45"><span>Unit</span><span>Ambassadors</span></div>
          {roots.length ? roots.map((r) => <Row key={String(r._id)} n={r} depth={0} />) : <div className="p-5"><EmptyState title="No units yet" body="Start with the country, then add provinces and cities below it. Or run pnpm amb:seed." /></div>}
        </Card>
        {manage ? (
          <Card title="Add a unit" description="Institutions have their own page with more details.">
            <ActionForm action={saveUnit} resetOnSuccess className="space-y-3">
              <input type="hidden" name="stay" value="1" />
              <Field label="Name"><input name="name" required maxLength={140} className={inputCls} /><FieldError name="name" /></Field>
              <Field label="Type"><select name="type" required className={inputCls}>{settings.unitTypes.filter((t) => t[0] !== 'institution').map((t) => <option key={t[0]} value={t[0]}>{t[1]}</option>)}</select></Field>
              <Field label="Inside" hint="Leave empty only for the top (the country)."><UnitSelect name="parent" units={options} empty="Top level" /></Field>
              <Field label="Objectives (optional)"><textarea name="objectives" rows={2} maxLength={1000} className={inputCls} /></Field>
              <SubmitButton>Add unit</SubmitButton>
            </ActionForm>
          </Card>
        ) : <Notice>You can view the structure. Changing it needs the “edit structure” permission.</Notice>}
      </div>
    </>
  );
}
