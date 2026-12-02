// FILE: modules/ambassadors/portal/Welcome.tsx — first sign-in: 1) own password  2) photo  3) profile. Nothing else opens before this is done.
import { redirect } from 'next/navigation';
import { Card, Field, inputCls } from '@/components/admin/ui';
import ActionForm, { FieldError, SubmitButton } from '@/components/admin/ActionForm';
import { logout } from '@/app/admin/_actions/auth';
import { requireMe } from '../access';
import { getSettings } from '../service';
import { setPassword } from '../actions/portal';
import { photoUrl } from '../components/ui';
import { PhotoUpload } from '../components/Uploads';
import ProfileForm from './ProfileForm';

export const metadata = { title: 'Welcome' };

export default async function Welcome() {
  const me = await requireMe({ onboarding: true });
  const { member, user } = me;
  if (!user.mustChangePassword && member.profileCompletedAt && member.photoKey) redirect('/portal');
  const settings = await getSettings();
  const step = user.mustChangePassword ? 1 : !member.photoKey ? 2 : 3;
  const steps = ['Choose your password', 'Add your photo', 'Complete your profile'];
  return (
    <main className="mx-auto max-w-[720px] px-4 py-10 sm:py-14">
      <div className="mb-8 flex items-start justify-between gap-4">
        <div>
          <p className="text-[12px] font-semibold uppercase tracking-[0.1em] text-emerald-soft">CCP Ambassador Programme</p>
          <h1 className="mt-1 text-[26px] font-bold leading-tight">Welcome, {member.name.replace(/^\[DEMO\]\s*/, '').split(' ')[0]}</h1>
          <p className="mt-1.5 text-[14px] text-paper/60">Your ambassador ID is <b className="font-mono text-paper">{member.ambassadorId}</b>. It is yours permanently. {me.title !== 'Ambassador' || me.appts.length ? <>You join as <b className="text-paper">{me.title}</b>{me.appts[0] ? `, ${me.appts[0].unit.name}` : ''}.</> : null}</p>
          {settings.welcomeNote && <p className="mt-2 text-[14px] text-paper/70">{settings.welcomeNote}</p>}
        </div>
        <form action={logout}><button className="whitespace-nowrap text-[12.5px] text-paper/45 hover:text-paper">Sign out</button></form>
      </div>
      <ol className="mb-6 grid grid-cols-3 gap-2" aria-label="Setup steps">
        {steps.map((s, i) => (
          <li key={s} aria-current={i + 1 === step ? 'step' : undefined} className={`rounded-lg border px-3 py-2.5 text-[12.5px] ${i + 1 < step ? 'border-emerald/30 bg-emerald/10 text-emerald-soft' : i + 1 === step ? 'border-white/25 bg-white/[0.06] font-semibold text-paper' : 'border-white/[0.08] text-paper/40'}`}>
            <span className="block text-[11px] opacity-70">{i + 1 < step ? '✓ Done' : `Step ${i + 1} of 3`}</span>{s}
          </li>
        ))}
      </ol>
      {step === 1 && (
        <Card title="Choose your own password" description="The password in your email was temporary. Pick one only you know.">
          <ActionForm action={setPassword} className="space-y-4">
            <Field label="Temporary password (from the email)"><input name="current" type="password" required autoComplete="current-password" className={inputCls} /><FieldError name="current" /></Field>
            <Field label="New password" hint="At least 12 characters, mixing three of: lowercase, uppercase, numbers, symbols."><input name="password" type="password" required minLength={12} maxLength={128} autoComplete="new-password" className={inputCls} /><FieldError name="password" /></Field>
            <Field label="New password again"><input name="again" type="password" required autoComplete="new-password" className={inputCls} /><FieldError name="again" /></Field>
            <SubmitButton pendingText="Saving…">Save password and continue</SubmitButton>
          </ActionForm>
        </Card>
      )}
      {step >= 2 && (
        <div className="space-y-5">
          <Card title="Your profile photo" description="Required. Your team lead and the programme staff recognise you by it, and it appears on your ambassador card.">
            <PhotoUpload current={photoUrl(member)} name={member.name} />
          </Card>
          {step === 3
            ? <Card title="Your profile" description="We filled in what we already know from your application. Check it and complete the rest."><ProfileForm m={member} first /></Card>
            : <p className="text-center text-[13.5px] text-paper/50">Upload your photo to continue to the last step.</p>}
        </div>
      )}
    </main>
  );
}
