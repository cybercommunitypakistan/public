// FILE: modules/ambassadors/portal/Achievements.tsx — points, awards, certificates, commendations
import { Badge, Card, EmptyState, PageHeader, fmtDate } from '@/components/admin/ui';
import { Stat } from '@/components/admin/kit';
import { requireMe } from '../access';
import { MemberNote, PointsEntry, Recognition } from '../models';
import { memberCertificates } from '../bridge';

export const metadata = { title: 'Achievements' };

export default async function Achievements() {
  const me = await requireMe();
  const id = me.member._id;
  const [points, awards, team, certs, praise] = await Promise.all([
    PointsEntry.find({ member: id }).sort({ createdAt: -1 }).limit(60).lean(), Recognition.find({ member: id }).sort({ createdAt: -1 }).lean(),
    Recognition.find({ member: null, unit: { $in: me.member.units } }).sort({ createdAt: -1 }).populate<{ unit: { name: string } | null }>('unit', 'name').lean(),
    memberCertificates(String(id), me.member.email).catch(() => []), MemberNote.find({ member: id, kind: 'commendation' }).sort({ createdAt: -1 }).lean(),
  ]);
  return (
    <>
      <PageHeader eyebrow="Me" title="Achievements" description="Everything here was checked by a person first. Points and awards are a record of real work — they do not promote anyone automatically." />
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4"><Stat label="Points" value={me.member.points} /><Stat label="Awards" value={awards.length + team.length} /><Stat label="Certificates" value={certs.length} /><Stat label="Commendations" value={praise.length} /></div>
      <div className="grid gap-5 lg:grid-cols-2">
        <div className="space-y-5">
          <Card title="Awards">
            {awards.length || team.length ? <ul className="space-y-3">{[...awards.map((a) => ({ a, t: '' })), ...team.map((a) => ({ a, t: a.unit?.name ?? 'your team' }))].map(({ a, t }) => (
              <li key={String(a._id)} className="flex gap-3"><span aria-hidden className="text-xl">🏅</span><div><p className="text-[14.5px] font-semibold">{a.award}{a.period ? ` — ${a.period}` : ''}</p>{t && <p className="text-[12.5px] text-emerald-soft">Team award: {t}</p>}{a.note && <p className="text-[13.5px] text-paper/70">{a.note}</p>}<p className="text-[12px] text-paper/40">{fmtDate(a.createdAt)}{a.points ? ` · +${a.points} points` : ''}</p></div></li>))}</ul>
              : <EmptyState title="No awards yet" body="Awards such as Ambassador of the Month are decided by the programme team, often on your lead’s recommendation." />}
          </Card>
          <Card title="Certificates" description="Each one can be checked by anyone on the public verification page.">
            {certs.length ? <ul className="divide-y divide-white/[0.06]">{certs.map((c) => (
              <li key={c.certId} className="flex flex-wrap items-center justify-between gap-3 py-3"><div className="min-w-0"><p className="text-[14px] font-medium">{c.title}{c.status === 'revoked' && <> <Badge tone="red">Revoked</Badge></>}</p><p className="text-[12.5px] text-paper/50">{c.event ? `${c.event} · ` : ''}{fmtDate(c.issuedAt)} · <span className="font-mono">{c.certId}</span></p></div>
                <span className="flex gap-3 text-[13px] font-semibold">{c.status !== 'revoked' && <a href={`/api/cert/file/${c.certId}?dl=1`} className="text-emerald-soft hover:underline">Download PDF</a>}<a href={`/verify/${c.certId}`} target="_blank" rel="noopener" className="text-emerald-soft hover:underline">Verify ↗</a></span></li>))}</ul>
              : <EmptyState title="No certificates yet" body="Certificates issued to your email address appear here automatically." />}
          </Card>
          {praise.length > 0 && <Card title="Commendations"><ul className="space-y-3">{praise.map((n) => <li key={String(n._id)} className="text-[13.5px]"><p className="whitespace-pre-line text-paper/80">{n.text}</p><p className="text-[12px] text-paper/40">{n.by} · {fmtDate(n.createdAt)}</p></li>)}</ul></Card>}
        </div>
        <Card title="Points history" className="self-start">
          {points.length ? <ul className="divide-y divide-white/[0.06]">{points.map((p) => <li key={String(p._id)} className="flex justify-between gap-3 py-2 text-[13.5px]"><span className="min-w-0"><span className="block truncate">{p.reason}</span><span className="text-[12px] text-paper/40">{fmtDate(p.createdAt)} · {p.by}</span></span><span className={`shrink-0 font-semibold ${p.points < 0 ? 'text-rose' : 'text-emerald-soft'}`}>{p.points > 0 ? '+' : ''}{p.points}</span></li>)}</ul>
            : <EmptyState title="No points yet" body="Points are added when a task you handed in is approved or an activity you logged is verified." />}
        </Card>
      </div>
    </>
  );
}
