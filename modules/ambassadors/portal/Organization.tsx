// FILE: modules/ambassadors/portal/Organization.tsx — where I sit: my positions, who I report to, my unit and the line above it
import { Badge, Card, EmptyState, PageHeader, fmtDate } from '@/components/admin/ui';
import { ACCESS_STATUSES, CAPABILITIES } from '../config';
import { requireMe } from '../access';
import { Appointment, Member, OrgUnit } from '../models';
import { managerOf } from '../service';
import { Person } from '../components/ui';

export const metadata = { title: 'My organisation' };
type P = { _id: unknown; name: string; ambassadorId: string; photoKey: string | null; photoV: number; status: string };

export default async function Organization() {
  const me = await requireMe();
  const home = me.member.primaryUnit ? await OrgUnit.findById(me.member.primaryUnit).lean() : null;
  const chainIds = home ? [...home.ancestors, home._id] : [];
  const [chain, leaders, mates, boss] = await Promise.all([
    OrgUnit.find({ _id: { $in: chainIds } }).select('name type ancestors').lean(),
    Appointment.find({ unit: { $in: chainIds }, status: 'active' }).populate<{ designation: { name: string; capabilities: string[]; order: number; wing: string } | null }>('designation', 'name capabilities order wing').populate<{ member: P | null }>('member', 'name ambassadorId photoKey photoV status').lean(),
    home ? Member.find({ units: home._id, status: { $in: ACCESS_STATUSES }, _id: { $ne: me.member._id } }).select('name ambassadorId photoKey photoV').sort({ name: 1 }).limit(60).lean() : [],
    managerOf(me.member),
  ]);
  const levels = chain.sort((a, b) => b.ancestors.length - a.ancestors.length);
  const lead = (unit: unknown) => leaders.filter((a) => String(a.unit) === String(unit) && a.designation?.capabilities.length && a.member && ACCESS_STATUSES.includes(a.member.status)).sort((a, b) => (a.designation?.order ?? 0) - (b.designation?.order ?? 0));
  const roleHere = (id: unknown) => leaders.filter((a) => String(a.member?._id) === String(id) && String(a.unit) === String(home?._id)).map((a) => a.designation?.name).join(', ');
  return (
    <>
      <PageHeader eyebrow="Programme" title="My organisation" description="Your place in the programme. Designations and teams can change; your ambassador ID and your record stay." />
      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <Card title="My positions">
            {me.appts.length ? <ul className="space-y-4">{me.appts.map((a) => (
              <li key={a.id}><p className="text-[15px] font-semibold">{a.acting ? 'Acting ' : ''}{a.designation.name} <span className="font-normal text-paper/55">· {a.unit.name}</span> {a.primary && me.appts.length > 1 && <Badge tone="blue">Primary</Badge>}</p>
                <p className="text-[12.5px] text-paper/45">{a.designation.tier} · since {fmtDate(a.startAt)}</p>
                {a.designation.responsibilities && <p className="mt-1.5 text-[13.5px] leading-relaxed text-paper/75">{a.designation.responsibilities}</p>}
                {a.designation.capabilities.length > 0 && <p className="mt-1.5 text-[12.5px] text-paper/50">In the portal you can: {a.designation.capabilities.map((c) => (CAPABILITIES as Record<string, string>)[c]?.toLowerCase()).filter(Boolean).join(' · ')} — within {a.unit.name} and everything below it{a.designation.wing === 'secureher' ? ' (SecureHer members)' : ''}.</p>}
              </li>))}</ul> : <EmptyState title="You are not placed in a unit yet" body="The programme team will assign you to your campus or city team." />}
          </Card>
          {home && (
            <Card title={`My team — ${home.name}`} description={`${mates.length + 1} member${mates.length ? 's' : ''}`}>
              {mates.length ? <ul className="grid gap-3 sm:grid-cols-2">{mates.map((m) => <li key={String(m._id)}><Person m={m} sub={roleHere(m._id) || 'Ambassador'} href={me.caps.has('team.view') ? `/portal/team/${m._id}` : undefined} /></li>)}</ul>
                : <p className="text-[14px] text-paper/55">You are the first member of this unit.</p>}
            </Card>
          )}
        </div>
        <div className="space-y-5">
          <Card title="I report to">{boss ? <Person m={boss} sub={boss.role} size={44} /> : <p className="text-[13.5px] text-paper/60">The programme team directly.</p>}</Card>
          {levels.length > 0 && (
            <Card title="The line above me">
              <ol className="space-y-4">{levels.map((u) => (
                <li key={String(u._id)} className="border-l-2 border-white/10 pl-3"><p className="text-[13.5px] font-semibold">{u.name} <span className="text-[11.5px] font-normal uppercase tracking-wide text-paper/40">{u.type}</span></p>
                  {lead(u._id).length ? <ul className="mt-2 space-y-2">{lead(u._id).slice(0, 4).map((a) => <li key={String(a._id)}><Person m={a.member!} sub={`${a.acting ? 'Acting ' : ''}${a.designation?.name}`} size={28} /></li>)}</ul> : <p className="mt-1 text-[12.5px] text-paper/40">No lead appointed</p>}</li>))}</ol>
            </Card>
          )}
        </div>
      </div>
    </>
  );
}
