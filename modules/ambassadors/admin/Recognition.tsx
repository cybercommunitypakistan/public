// FILE: modules/ambassadors/admin/Recognition.tsx — awards, optional award certificates, and the points table
import Link from 'next/link';
import { can, requirePermission } from '@/lib/auth/guard';
import { db } from '@/lib/db';
import { Card, EmptyState, Field, PageHeader, Table, Td, fmtDate, inputCls } from '@/components/admin/ui';
import { Notice } from '@/components/admin/kit';
import ActionForm, { FieldError, SubmitButton } from '@/components/admin/ActionForm';
import ConfirmAction from '@/components/admin/ConfirmAction';
import { ACCESS_STATUSES } from '../config';
import { Member, Recognition as Rec } from '../models';
import { getSettings, unitOptions } from '../service';
import { deleteAward, giveAward } from '../actions/work';
import { certTemplates } from '../bridge';
import { Person, UnitSelect } from '../components/ui';

export const metadata = { title: 'Awards & points' };

export default async function Recognition() {
  const user = await requirePermission('amb.review');
  await db.connect();
  const [settings, awards, top, units, templates] = await Promise.all([
    getSettings(),
    Rec.find().sort({ createdAt: -1 }).limit(60).populate<{ member: { _id: unknown; name: string; ambassadorId: string; photoKey: string | null; photoV: number } | null }>('member', 'name ambassadorId photoKey photoV').populate<{ unit: { name: string } | null }>('unit', 'name').lean(),
    Member.find({ status: { $in: ACCESS_STATUSES }, points: { $gt: 0 } }).sort({ points: -1 }).limit(25).select('name ambassadorId photoKey photoV points city').lean(),
    unitOptions(), certTemplates().catch(() => []),
  ]);
  const canCert = can(user, 'certificates.issue');
  return (
    <>
      <PageHeader eyebrow="Ambassador programme" title="Awards & points" description="Awards are given by people, never automatically. Points come only from approved tasks, verified activities and awards — the table below is a guide for your decision, not a promotion rule." />
      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <Card title="Awards given" padded={false}>
            {awards.length ? <Table head={['Award', 'To', 'When', '']}>{awards.map((a) => (
              <tr key={String(a._id)}>
                <Td><span className="font-medium text-paper">{a.award}</span><span className="block text-[12px] text-paper/45">{[a.period, a.points ? `${a.points} pts` : '', a.note].filter(Boolean).join(' · ')}</span></Td>
                <Td>{a.member ? <Person m={a.member} href={`/admin/ambassadors/members/${a.member._id}`} size={28} /> : a.unit ? <span>Team: {a.unit.name}</span> : '—'}{a.certId && <Link href={`/admin/certificates/${a.certId}`} className="mt-1 block font-mono text-[12px] text-emerald-soft hover:underline">{a.certId}</Link>}</Td>
                <Td className="whitespace-nowrap text-paper/60">{fmtDate(a.createdAt)}<span className="block text-[12px] text-paper/40">by {a.by}</span></Td>
                <Td><ConfirmAction action={deleteAward.bind(null, String(a._id))} confirm={`Withdraw “${a.award}”? Its points are taken back.`}>Withdraw</ConfirmAction></Td>
              </tr>))}</Table> : <div className="p-5"><EmptyState title="No awards given yet" body="Use the form to recognise a member or a whole team." /></div>}
          </Card>
          <Card title="Points table" description="Active members with the most points." padded={false}>
            {top.length ? <Table head={['#', 'Ambassador', 'City', 'Points']}>{top.map((m, i) => <tr key={String(m._id)}><Td className="w-10 text-paper/45">{i + 1}</Td><Td><Person m={m} href={`/admin/ambassadors/members/${m._id}`} size={28} /></Td><Td className="text-paper/60">{m.city || '—'}</Td><Td className="font-semibold">{m.points}</Td></tr>)}</Table>
              : <div className="p-5"><EmptyState title="Nobody has points yet" body="Points appear once tasks are approved and activities verified." /></div>}
          </Card>
        </div>
        <Card title="Give an award">
          <ActionForm action={giveAward} resetOnSuccess className="space-y-3">
            <Field label="Award"><select name="award" required className={inputCls}>{settings.awards.map((a) => <option key={a}>{a}</option>)}</select><FieldError name="award" /></Field>
            <Field label="For (period)" hint="e.g. November 2026, or 2026"><input name="period" maxLength={60} className={inputCls} /></Field>
            <Field label="Winner(s)" hint="Ambassador IDs, separated by commas or new lines. Several people can receive it at once."><textarea name="memberIds" rows={2} placeholder="CCP-AMB-0001" className={`${inputCls} font-mono text-[13px]`} /><FieldError name="memberIds" /></Field>
            <Field label="Team (for team awards)" hint="Leave the winners empty to give it to the team as a whole."><UnitSelect units={units} empty="—" /></Field>
            <Field label="Citation (optional)"><textarea name="note" rows={2} maxLength={600} className={inputCls} /></Field>
            <Field label="Bonus points per winner"><input name="points" type="number" min={0} max={1000} defaultValue={0} className={inputCls} /></Field>
            {canCert && templates.length > 0 ? (<>
              <Field label="Certificate (optional)" hint="Issues a verifiable certificate from this template to every winner."><select name="template" className={inputCls}><option value="">No certificate</option>{templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></Field>
              <label className="flex items-center gap-2 text-[13.5px]"><input type="checkbox" name="sendEmail" defaultChecked /> Email the certificate</label>
            </>) : <Notice>{canCert ? <>To attach a certificate, first create a template under <Link href="/admin/certificates/templates" className="underline">Certificates → Templates</Link>.</> : 'Attaching a certificate needs the “issue certificates” permission.'}</Notice>}
            <SubmitButton pendingText="Recording…">Give award</SubmitButton>
          </ActionForm>
        </Card>
      </div>
    </>
  );
}
