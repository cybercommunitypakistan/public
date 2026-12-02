// FILE: modules/ambassadors/portal/Profile.tsx — my card, my details, my password, formal notices
import { Badge, Card, Field, PageHeader, fmtDate, inputCls } from '@/components/admin/ui';
import { Avatar } from '@/components/admin/kit';
import ActionForm, { FieldError, SubmitButton } from '@/components/admin/ActionForm';
import { MEMBER_STATUSES } from '../config';
import { requireMe } from '../access';
import { MemberNote } from '../models';
import { setPassword } from '../actions/portal';
import { SecureHerTag, StatusBadge, photoUrl } from '../components/ui';
import { PhotoUpload } from '../components/Uploads';
import ProfileForm from './ProfileForm';

export const metadata = { title: 'Profile' };

export default async function Profile() {
  const me = await requireMe();
  const m = me.member;
  const warnings = await MemberNote.find({ member: m._id, kind: 'warning' }).sort({ createdAt: -1 }).lean();
  return (
    <>
      <PageHeader eyebrow="Programme" title="Profile" />
      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5">
          <div className="overflow-hidden rounded-2xl border border-white/[0.1] bg-gradient-to-b from-emerald/15 to-ink-2 p-6 text-center print:border-black">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-emerald-soft">CCP Ambassador</p>
            <div className="mt-4 flex justify-center"><Avatar src={photoUrl(m)} name={m.name} size={104} /></div>
            <p className="mt-4 text-[19px] font-bold leading-tight">{m.name}</p>
            <p className="mt-1 text-[13.5px] text-paper/65">{me.appts.length ? me.appts.map((a) => `${a.acting ? 'Acting ' : ''}${a.designation.name}`).join(' · ') : 'Ambassador'}</p>
            <p className="text-[12.5px] text-paper/50">{me.appts[0]?.unit.name}</p>
            <p className="mt-4 inline-block rounded-lg border border-white/15 bg-black/20 px-4 py-2 font-mono text-[16px] font-bold tracking-wide">{m.ambassadorId}</p>
            <div className="mt-3 flex justify-center gap-2"><StatusBadge list={MEMBER_STATUSES} value={m.status} />{m.secureHer && <SecureHerTag />}</div>
            <p className="mt-3 text-[12px] text-paper/40">Member since {fmtDate(m.joinedAt)}</p>
          </div>
          <Card title="Photo"><PhotoUpload current={photoUrl(m)} name={m.name} /></Card>
          <Card title="Change password">
            <ActionForm action={setPassword} resetOnSuccess className="space-y-3">
              <Field label="Current password"><input name="current" type="password" required autoComplete="current-password" className={inputCls} /><FieldError name="current" /></Field>
              <Field label="New password" hint="At least 12 characters."><input name="password" type="password" required minLength={12} autoComplete="new-password" className={inputCls} /><FieldError name="password" /></Field>
              <Field label="New password again"><input name="again" type="password" required autoComplete="new-password" className={inputCls} /><FieldError name="again" /></Field>
              <SubmitButton variant="secondary">Change password</SubmitButton>
              <p className="text-[12px] text-paper/45">Changing it signs you out on every other device.</p>
            </ActionForm>
          </Card>
        </div>
        <div className="space-y-5 lg:col-span-2">
          {warnings.length > 0 && <Card title="Formal notices"><ul className="space-y-3">{warnings.map((w) => <li key={String(w._id)} className="text-[13.5px]"><Badge tone="red">Warning</Badge> <span className="text-paper/45">{w.by} · {fmtDate(w.createdAt)}</span><p className="mt-1 whitespace-pre-line text-paper/80">{w.text}</p></li>)}</ul></Card>}
          <Card title="My details" description={`Sign-in email: ${m.email}. To change it, ask the programme team.`}><ProfileForm m={m} /></Card>
        </div>
      </div>
    </>
  );
}
