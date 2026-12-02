// FILE: modules/ambassadors/admin/MemberDetail.tsx — one ambassador: profile, positions and history, work, notes, status
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { can, requirePermission } from '@/lib/auth/guard';
import { db } from '@/lib/db';
import { Badge, Card, Field, PageHeader, fmtDate, inputCls } from '@/components/admin/ui';
import { Avatar, DefList, Stat } from '@/components/admin/kit';
import ActionForm, { FieldError, SubmitButton } from '@/components/admin/ActionForm';
import ConfirmAction from '@/components/admin/ConfirmAction';
import { isId } from '@/lib/admin/result';
import { MEMBER_STATUSES, PROVINCES } from '../config';
import { Activity, Appointment, Designation, Member, MemberNote, PointsEntry, Recognition, Report, TaskWork } from '../models';
import { managerOf, unitOptions } from '../service';
import { addNote, adjustPoints, appointAction, changeStatus, endAppointmentAction, resetPasswordAction, transferMember, updateMember } from '../actions/people';
import { setManager } from '../actions/structure';
import { memberCertificates } from '../bridge';
import { SecureHerTag, StatusBadge, UnitSelect, photoUrl } from '../components/ui';

export const metadata = { title: 'Ambassador' };

export default async function MemberDetail({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePermission('amb.view');
  const { id } = await params;
  if (!isId(id)) notFound();
  await db.connect();
  const m = await Member.findById(id).lean();
  if (!m) notFound();
  const [appts, units, desigs, notes, points, awards, tasks, activities, reports, boss, certs, explicit] = await Promise.all([
    Appointment.find({ member: id }).sort({ status: 1, startAt: -1 }).populate<{ designation: { name: string } | null }>('designation', 'name').populate<{ unit: { _id: unknown; name: string } | null }>('unit', 'name').lean(),
    unitOptions(), Designation.find({ active: true }).sort({ order: 1 }).select('name tier').lean(),
    MemberNote.find({ member: id }).sort({ createdAt: -1 }).limit(30).lean(), PointsEntry.find({ member: id }).sort({ createdAt: -1 }).limit(12).lean(),
    Recognition.find({ member: id }).sort({ createdAt: -1 }).lean(),
    TaskWork.aggregate<{ _id: string; n: number }>([{ $match: { member: m._id } }, { $group: { _id: '$status', n: { $sum: 1 } } }]),
    Activity.aggregate<{ _id: string; n: number; reach: number }>([{ $match: { member: m._id } }, { $group: { _id: '$status', n: { $sum: 1 }, reach: { $sum: '$reach' } } }]),
    Report.countDocuments({ member: id }), managerOf(m), memberCertificates(id, m.email).catch(() => []), m.manager ? Member.findById(m.manager).select('ambassadorId').lean() : null,
  ]);
  const manage = can(user, 'amb.members'), review = can(user, 'amb.review');
  const t = (s: string) => tasks.find((x) => x._id === s)?.n ?? 0, act = activities.find((x) => x._id === 'approved');
  const active = appts.filter((a) => a.status === 'active'), past = appts.filter((a) => a.status !== 'active');
  const tiers = [...new Set(desigs.map((d) => d.tier))];
  const noteTone = { note: 'neutral', warning: 'red', commendation: 'green', recommendation: 'blue' } as const;
  return (
    <>
      <PageHeader eyebrow={<Link href="/admin/ambassadors/members" className="hover:underline">← Members</Link>} title={m.name}
        description={`${m.ambassadorId} · joined ${fmtDate(m.joinedAt)}${m.lastSeenAt ? ` · last seen ${fmtDate(m.lastSeenAt)}` : ''}`}
        actions={<><StatusBadge list={MEMBER_STATUSES} value={m.status} />{m.secureHer && <SecureHerTag />}{manage && <ConfirmAction action={resetPasswordAction.bind(null, id)} variant="secondary" confirm="Reset this member’s password? They are signed out and get a new temporary password.">Reset password</ConfirmAction>}</>} />
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Points" value={m.points} hint="from verified work only" />
        <Stat label="Tasks approved" value={t('approved')} hint={`${t('todo') + t('changes')} open · ${t('submitted')} in review`} />
        <Stat label="Verified activities" value={act?.n ?? 0} hint={act?.reach ? `${act.reach} people reached` : undefined} />
        <Stat label="Reports filed" value={reports} hint={`${awards.length} award(s) · ${certs.length} certificate(s)`} />
      </div>
      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <Card title="Profile" actions={!m.profileCompletedAt ? <Badge tone="amber">Not completed by the member yet</Badge> : undefined}>
            <div className="mb-4 flex items-center gap-4"><Avatar src={photoUrl(m)} name={m.name} size={72} /><div className="text-[13.5px] text-paper/60">{m.bio || 'No bio yet.'}</div></div>
            <DefList items={[['Email', m.email], ['WhatsApp', m.phone], ['Gender', m.gender], ['City', [m.city, m.province].filter(Boolean).join(', ')], ['Institution', [m.institutionName, m.campus].filter(Boolean).join(' · ')], ['Status', m.educationStatus], ['Field', m.fieldOfStudy],
              ['Level · domain', [m.level, m.domain].filter(Boolean).join(' · ')], ['Skills', m.skills.join(', ')], ['LinkedIn', /^https:\/\//.test(m.linkedin) ? <a key="l" href={m.linkedin} target="_blank" rel="noopener noreferrer nofollow" className="break-all text-emerald-soft hover:underline">{m.linkedin}</a> : m.linkedin],
              ['Reports to', boss ? `${boss.name} (${boss.role})` : 'Programme team — no lead above them yet'], ['From application', m.application ? <Link key="a" href={`/admin/ambassadors/applications/${m.application}`} className="text-emerald-soft hover:underline">Open application</Link> : null]]} />
            {manage && (
              <details className="mt-5 border-t border-white/[0.07] pt-4"><summary className="cursor-pointer text-[13.5px] font-semibold text-emerald-soft">Edit basic details</summary>
                <ActionForm action={updateMember} className="mt-4 space-y-4">
                  <input type="hidden" name="id" value={id} />
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="Full name"><input name="name" required defaultValue={m.name} maxLength={80} className={inputCls} /></Field>
                    <Field label="Email"><input name="email" type="email" required defaultValue={m.email} className={inputCls} /><FieldError name="email" /></Field>
                    <Field label="WhatsApp"><input name="phone" defaultValue={m.phone} maxLength={30} className={inputCls} /></Field>
                    <Field label="City"><input name="city" defaultValue={m.city} maxLength={80} className={inputCls} /></Field>
                    <Field label="Province"><select name="province" defaultValue={m.province} className={inputCls}><option value="">—</option>{PROVINCES.map((p) => <option key={p}>{p}</option>)}</select></Field>
                    <Field label="Institution"><input name="institutionName" defaultValue={m.institutionName} maxLength={160} className={inputCls} /></Field>
                    <Field label="Campus"><input name="campus" defaultValue={m.campus} maxLength={120} className={inputCls} /></Field>
                    <Field label="Field of study / work"><input name="fieldOfStudy" defaultValue={m.fieldOfStudy} maxLength={120} className={inputCls} /></Field>
                  </div>
                  <input type="hidden" name="educationStatus" value={m.educationStatus} />
                  <label className="flex items-center gap-2 text-[13.5px]"><input type="checkbox" name="secureHer" defaultChecked={m.secureHer} /> Member of SecureHer</label>
                  <SubmitButton variant="secondary">Save details</SubmitButton>
                </ActionForm>
              </details>
            )}
          </Card>

          <Card title="Positions" description="A member can hold several positions at once. Ending one never deletes it: it moves to history.">
            {active.length ? <ul className="divide-y divide-white/[0.06]">{active.map((a) => (
              <li key={String(a._id)} className="flex flex-wrap items-center justify-between gap-3 py-2.5 text-[14px]">
                <span><span className="font-semibold">{a.acting ? 'Acting ' : ''}{a.designation?.name ?? 'Removed designation'}</span> <span className="text-paper/55">· <Link href={`/admin/ambassadors/structure/${a.unit?._id}`} className="hover:text-emerald-soft hover:underline">{a.unit?.name ?? 'Removed unit'}</Link></span>
                  {a.primary && <span className="ml-2"><Badge tone="blue">Primary</Badge></span>}<span className="block text-[12px] text-paper/40">since {fmtDate(a.startAt)} · appointed by {a.appointedBy || '—'}{a.note ? ` · ${a.note}` : ''}</span></span>
                {manage && <ConfirmAction action={endAppointmentAction.bind(null, String(a._id))} confirm={`End “${a.designation?.name}” at ${a.unit?.name}?`}>End</ConfirmAction>}
              </li>))}</ul> : <p className="text-[14px] text-amber-200/90">Not assigned to any unit. They have no manager and receive no team tasks.</p>}
            {manage && (
              <div className="mt-4 grid gap-4 border-t border-white/[0.07] pt-4 md:grid-cols-2">
                <ActionForm action={appointAction} resetOnSuccess className="space-y-3">
                  <p className="text-[13px] font-semibold text-paper/80">Appoint to a position</p>
                  <input type="hidden" name="member" value={id} />
                  <select name="designation" required aria-label="Designation" className={inputCls}><option value="">Designation…</option>{tiers.map((tier) => <optgroup key={tier} label={tier}>{desigs.filter((d) => d.tier === tier).map((d) => <option key={String(d._id)} value={String(d._id)}>{d.name}</option>)}</optgroup>)}</select>
                  <UnitSelect units={units} required />
                  <div className="grid grid-cols-2 gap-2"><label className="text-[12.5px] text-paper/60">Starts<input name="startAt" type="date" className={`${inputCls} mt-1`} /></label><label className="text-[12.5px] text-paper/60">Note<input name="note" maxLength={300} className={`${inputCls} mt-1`} /></label></div>
                  <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-[13px]">
                    <label className="flex items-center gap-1.5"><input type="checkbox" name="primary" /> Primary position</label>
                    <label className="flex items-center gap-1.5"><input type="checkbox" name="acting" /> Acting</label>
                    <label className="flex items-center gap-1.5"><input type="checkbox" name="replace" /> Replace the current holder</label>
                  </div>
                  <SubmitButton variant="secondary" pendingText="Appointing…">Appoint</SubmitButton>
                </ActionForm>
                <div className="space-y-4">
                  <ActionForm action={transferMember} className="space-y-3">
                    <p className="text-[13px] font-semibold text-paper/80">Transfer to another unit</p>
                    <input type="hidden" name="member" value={id} />
                    <UnitSelect units={units} required empty="Move to…" />
                    <p className="text-[12px] text-paper/45">Ends all current positions and places them in the new unit as Ambassador.</p>
                    <SubmitButton variant="secondary">Transfer</SubmitButton>
                  </ActionForm>
                  <ActionForm action={setManager} className="space-y-2">
                    <p className="text-[13px] font-semibold text-paper/80">Reports to (override)</p>
                    <input type="hidden" name="member" value={id} />
                    <input name="manager" defaultValue={explicit?.ambassadorId ?? ''} placeholder="Ambassador ID, or empty for automatic" className={inputCls} /><FieldError name="manager" />
                    <SubmitButton variant="secondary">Save</SubmitButton>
                  </ActionForm>
                </div>
              </div>
            )}
            {past.length > 0 && (
              <details className="mt-4 border-t border-white/[0.07] pt-3"><summary className="cursor-pointer text-[13px] text-paper/60">History ({past.length})</summary>
                <ul className="mt-2 space-y-1.5 text-[13px] text-paper/60">{past.map((a) => <li key={String(a._id)}>{a.acting ? 'Acting ' : ''}{a.designation?.name} · {a.unit?.name} — {fmtDate(a.startAt)} to {fmtDate(a.endAt)}{a.endedReason ? ` (${a.endedReason})` : ''}</li>)}</ul></details>
            )}
          </Card>

          <Card title="Awards and certificates">
            {awards.length || certs.length ? <ul className="space-y-2 text-[13.5px]">
              {awards.map((a) => <li key={String(a._id)}>🏅 <span className="font-semibold">{a.award}</span>{a.period ? ` · ${a.period}` : ''} <span className="text-paper/45">· {fmtDate(a.createdAt)} · by {a.by}</span></li>)}
              {certs.map((c) => <li key={c.certId}>📄 <Link href={`/admin/certificates/${c.certId}`} className="text-emerald-soft hover:underline">{c.title}</Link>{c.event ? ` · ${c.event}` : ''} <span className="font-mono text-[12px] text-paper/45">{c.certId}</span>{c.status === 'revoked' && <> <Badge tone="red">Revoked</Badge></>}</li>)}
            </ul> : <p className="text-[13.5px] text-paper/50">None yet. Give awards under <Link href="/admin/ambassadors/recognition" className="text-emerald-soft underline">Awards &amp; points</Link>.</p>}
          </Card>
        </div>

        <div className="space-y-5">
          {manage && (
            <Card title="Status">
              <ActionForm action={changeStatus} className="space-y-3">
                <input type="hidden" name="id" value={id} />
                <select name="status" defaultValue={m.status} aria-label="Status" className={inputCls}>{MEMBER_STATUSES.map((s) => <option key={s[0]} value={s[0]}>{s[1]}</option>)}</select>
                <input name="note" maxLength={300} defaultValue="" placeholder="Reason (required to suspend or terminate)" className={inputCls} /><FieldError name="note" />
                <p className="text-[12px] text-paper/45">Suspended, resigned, terminated and alumni members can’t sign in. Resigned / terminated / alumni also ends their positions. Nothing is deleted.</p>
                <SubmitButton variant="secondary">Update status</SubmitButton>
              </ActionForm>
              {m.statusNote && <p className="mt-3 text-[12.5px] text-paper/50">Last note: {m.statusNote}</p>}
            </Card>
          )}
          {review && (
            <Card title="Points" description="Corrections only. Normal points come from approved tasks and verified activities.">
              <ActionForm action={adjustPoints} resetOnSuccess className="space-y-3">
                <input type="hidden" name="member" value={id} />
                <div className="flex gap-2"><input name="points" type="number" min={-1000} max={1000} required placeholder="+10 / −10" aria-label="Points" className={`${inputCls} !w-28`} /><input name="reason" required maxLength={200} placeholder="Reason" aria-label="Reason" className={inputCls} /></div>
                <FieldError name="points" /><FieldError name="reason" />
                <SubmitButton variant="secondary">Record</SubmitButton>
              </ActionForm>
              {points.length > 0 && <ul className="mt-4 space-y-1.5 border-t border-white/[0.07] pt-3 text-[12.5px] text-paper/60">{points.map((p) => <li key={String(p._id)} className="flex justify-between gap-3"><span className="min-w-0 truncate">{p.reason} <span className="text-paper/35">· {p.by}</span></span><span className={p.points < 0 ? 'text-rose' : 'text-emerald-soft'}>{p.points > 0 ? '+' : ''}{p.points}</span></li>)}</ul>}
            </Card>
          )}
          <Card title="Notes, warnings, commendations">
            {manage && (
              <ActionForm action={addNote} resetOnSuccess className="mb-4 space-y-3">
                <input type="hidden" name="member" value={id} />
                <select name="kind" aria-label="Kind" className={inputCls}><option value="note">Internal note (staff only)</option><option value="commendation">Commendation (member is told)</option><option value="warning">Formal warning (member is told)</option></select>
                <textarea name="text" rows={3} maxLength={1500} required placeholder="Write here…" className={inputCls} /><FieldError name="text" />
                <SubmitButton variant="secondary">Add</SubmitButton>
              </ActionForm>
            )}
            {notes.length ? <ul className="space-y-3 text-[13px]">{notes.map((n) => <li key={String(n._id)}><Badge tone={noteTone[n.kind]}>{n.kind}</Badge> <span className="text-paper/45">{n.by} · {fmtDate(n.createdAt)}</span><p className="mt-1 whitespace-pre-line text-paper/75">{n.text}</p></li>)}</ul> : <p className="text-[13px] text-paper/50">Nothing recorded.</p>}
          </Card>
        </div>
      </div>
    </>
  );
}
