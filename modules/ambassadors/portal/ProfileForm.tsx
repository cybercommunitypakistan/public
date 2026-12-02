// FILE: modules/ambassadors/portal/ProfileForm.tsx — the profile form (first sign-in and later edits)
import { Field, inputCls } from '@/components/admin/ui';
import ActionForm, { FieldError, SubmitButton } from '@/components/admin/ActionForm';
import { CYBER_LEVELS, DOMAINS, EDU_STATUSES, PROVINCES } from '../config';
import type { IMember } from '../models';
import { saveProfile } from '../actions/portal';

const opts = (list: string[]) => list.map((o) => <option key={o}>{o}</option>);

export default function ProfileForm({ m, first }: { m: IMember; first?: boolean }) {
  return (
    <ActionForm action={saveProfile} className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Full name" hint="As it should appear on certificates."><input name="name" required defaultValue={m.name} maxLength={80} autoComplete="name" className={inputCls} /><FieldError name="name" /></Field>
        <Field label="WhatsApp number" hint="With country code."><input name="phone" required defaultValue={m.phone} placeholder="+92 300 1234567" inputMode="tel" autoComplete="tel" className={inputCls} /><FieldError name="phone" /></Field>
        <Field label="Gender"><select name="gender" required defaultValue={m.gender} className={inputCls}><option value="">Choose…</option>{opts(['Female', 'Male', 'Prefer not to say'])}</select><FieldError name="gender" /></Field>
        <Field label="Country"><input name="country" required defaultValue={m.country || 'Pakistan'} maxLength={60} autoComplete="country-name" className={inputCls} /><FieldError name="country" /></Field>
        <Field label="Province / territory"><select name="province" defaultValue={m.province} className={inputCls}><option value="">Outside Pakistan / not sure</option>{opts(PROVINCES)}</select></Field>
        <Field label="City"><input name="city" required defaultValue={m.city} maxLength={80} autoComplete="address-level2" className={inputCls} /><FieldError name="city" /></Field>
        <Field label="Institution or organisation"><input name="institutionName" required defaultValue={m.institutionName} maxLength={160} autoComplete="organization" className={inputCls} /><FieldError name="institutionName" /></Field>
        <Field label="Campus / department (optional)"><input name="campus" defaultValue={m.campus} maxLength={120} className={inputCls} /></Field>
        <Field label="Education or professional status"><select name="educationStatus" required defaultValue={m.educationStatus} className={inputCls}><option value="">Choose…</option>{opts(EDU_STATUSES)}</select><FieldError name="educationStatus" /></Field>
        <Field label="Field of study or work"><input name="fieldOfStudy" defaultValue={m.fieldOfStudy} maxLength={120} className={inputCls} /></Field>
        <Field label="Your level in cybersecurity"><select name="level" defaultValue={m.level} className={inputCls}><option value="">Choose…</option>{opts(CYBER_LEVELS)}</select></Field>
        <Field label="Primary domain"><select name="domain" defaultValue={m.domain} className={inputCls}><option value="">Choose…</option>{opts(DOMAINS)}</select></Field>
      </div>
      <Field label="LinkedIn profile (optional)"><input name="linkedin" defaultValue={m.linkedin} placeholder="https://linkedin.com/in/…" maxLength={200} inputMode="url" className={inputCls} /><FieldError name="linkedin" /></Field>
      <Field label="Skills (optional)" hint="Separate with commas: public speaking, design, CTF, video editing…"><input name="skills" defaultValue={m.skills.join(', ')} maxLength={400} className={inputCls} /></Field>
      <Field label="Short bio (optional)" hint="Two or three lines your team will see."><textarea name="bio" rows={3} maxLength={600} defaultValue={m.bio} className={inputCls} /></Field>
      <input type="hidden" name="interests" value={m.interests} />
      <label className="flex items-start gap-2 text-[13.5px]"><input type="checkbox" name="secureHer" defaultChecked={m.secureHer} className="mt-0.5" /><span>I want to be part of <b>SecureHer</b>, the women’s wing of CCP <span className="text-paper/50">(for women only)</span></span></label>
      <SubmitButton pendingText="Saving…">{first ? 'Save and continue' : 'Save profile'}</SubmitButton>
    </ActionForm>
  );
}
