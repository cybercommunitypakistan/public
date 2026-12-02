// FILE: modules/ambassadors/admin/MemberNew.tsx — add one ambassador with a role; credentials are emailed
import Link from 'next/link';
import { requirePermission } from '@/lib/auth/guard';
import { db } from '@/lib/db';
import { Card, Field, PageHeader, inputCls } from '@/components/admin/ui';
import { Notice } from '@/components/admin/kit';
import ActionForm, { FieldError, SubmitButton } from '@/components/admin/ActionForm';
import { mailConfigured } from '@/lib/mail';
import { PROVINCES } from '../config';
import { Designation } from '../models';
import { unitOptions } from '../service';
import { createMemberAction } from '../actions/people';
import { UnitSelect } from '../components/ui';

export const metadata = { title: 'Add ambassador' };

export default async function MemberNew() {
  await requirePermission('amb.members');
  await db.connect();
  const [units, desigs] = await Promise.all([unitOptions(), Designation.find({ active: true }).sort({ order: 1 }).select('name tier unitTypes').lean()]);
  const tiers = [...new Set(desigs.map((d) => d.tier))];
  return (
    <>
      <PageHeader eyebrow={<Link href="/admin/ambassadors/members" className="hover:underline">← Members</Link>} title="Add ambassador"
        description="They get a permanent ambassador ID and an email with a temporary password. At first sign-in they must choose their own password, complete their profile and add a photo." />
      <div className="max-w-3xl">
        {!mailConfigured() && <Notice tone="warn">Email is not set up (RESEND_API_KEY / MAIL_FROM). The temporary password will be shown here once after saving, for you to pass on.</Notice>}
        <Card>
          <ActionForm action={createMemberAction} resetOnSuccess className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Full name"><input name="name" required maxLength={80} autoComplete="off" className={inputCls} /><FieldError name="name" /></Field>
              <Field label="Email" hint="Their sign-in name. Sign-in details go here."><input name="email" type="email" required maxLength={254} autoComplete="off" className={inputCls} /><FieldError name="email" /></Field>
              <Field label="WhatsApp (optional)"><input name="phone" maxLength={30} placeholder="+92 300 1234567" className={inputCls} /></Field>
              <Field label="City (optional)"><input name="city" maxLength={80} className={inputCls} /></Field>
              <Field label="Province (optional)"><select name="province" className={inputCls}><option value="">—</option>{PROVINCES.map((p) => <option key={p}>{p}</option>)}</select></Field>
              <Field label="Institution (optional)"><input name="institutionName" maxLength={160} className={inputCls} /></Field>
            </div>
            <div className="grid gap-4 border-t border-white/[0.07] pt-5 sm:grid-cols-2">
              <Field label="Designation" hint="What they do. Each designation carries its own portal rights.">
                <select name="designation" className={inputCls}><option value="">Ambassador (no leadership role)</option>
                  {tiers.filter((t) => t !== 'Members').map((t) => <optgroup key={t} label={t}>{desigs.filter((d) => d.tier === t).map((d) => <option key={String(d._id)} value={String(d._id)}>{d.name}{d.unitTypes.length ? ` — ${d.unitTypes.join(' / ')}` : ''}</option>)}</optgroup>)}
                </select>
              </Field>
              <Field label="Unit" hint="Where they hold it: the country, a province, a city, a campus…"><UnitSelect units={units} empty="Not assigned yet" /><FieldError name="unit" /></Field>
            </div>
            <div className="space-y-2 text-[13.5px]">
              <label className="flex items-center gap-2"><input type="checkbox" name="secureHer" /> Member of SecureHer (women’s wing)</label>
              <label className="flex items-center gap-2"><input type="checkbox" name="sendEmail" defaultChecked /> Email the sign-in details now</label>
            </div>
            <SubmitButton pendingText="Creating…">Create ambassador</SubmitButton>
          </ActionForm>
        </Card>
      </div>
    </>
  );
}
