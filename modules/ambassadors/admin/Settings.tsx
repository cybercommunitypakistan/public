// FILE: modules/ambassadors/admin/Settings.tsx — programme settings
import { requirePermission } from '@/lib/auth/guard';
import { Card, Field, PageHeader, inputCls } from '@/components/admin/ui';
import { DefList, Notice } from '@/components/admin/kit';
import ActionForm, { FieldError, SubmitButton } from '@/components/admin/ActionForm';
import { mailConfigured } from '@/lib/mail';
import { storageName } from '@/lib/files/store';
import { applicationsOpen, getSettings, siteUrl } from '../service';
import { saveSettings } from '../actions/structure';
import { dateInput } from '../components/ui';

export const metadata = { title: 'Programme settings' };

export default async function Settings() {
  await requirePermission('amb.settings');
  const s = await getSettings();
  return (
    <>
      <PageHeader eyebrow="Ambassador programme" title="Programme settings" />
      <div className="grid gap-5 lg:grid-cols-3">
        <ActionForm action={saveSettings} className="space-y-5 lg:col-span-2">
          <Card title="Public applications" description={`Open or close recruitment from the Applications page. Currently ${applicationsOpen(s) ? 'open' : 'closed'}.`}>
            <div className="space-y-4">
              <Field label="Introduction on the application page"><textarea name="applicationIntro" rows={3} maxLength={2000} defaultValue={s.applicationIntro} placeholder="Who should apply, what ambassadors do, how long it takes…" className={inputCls} /></Field>
              <Field label="Message shown while applications are closed"><textarea name="closedMessage" rows={2} maxLength={500} defaultValue={s.closedMessage} className={inputCls} /></Field>
              <Field label="Close automatically after (optional)" hint="End of that day, Pakistan time."><input name="closesAt" type="date" defaultValue={dateInput(s.closesAt)} className={`${inputCls} sm:!w-56`} /><FieldError name="closesAt" /></Field>
            </div>
          </Card>
          <Card title="Members">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Ambassador ID prefix" hint="New IDs look like CCP-AMB-0042. Existing IDs never change."><input name="idPrefix" defaultValue={s.idPrefix} maxLength={12} className={inputCls} /><FieldError name="idPrefix" /></Field>
              <Field label="Default points for a verified activity" hint="The reviewer can change it per activity."><input name="activityPoints" type="number" min={0} max={100} defaultValue={s.activityPoints} className={inputCls} /></Field>
              <Field label="When reports are due" hint="Shown on every member’s Reports page."><input name="reportDay" defaultValue={s.reportDay} maxLength={40} className={inputCls} /></Field>
            </div>
            <div className="mt-4"><Field label="Welcome note" hint="Shown on the first sign-in screen."><textarea name="welcomeNote" rows={2} maxLength={1000} defaultValue={s.welcomeNote} className={inputCls} /></Field></div>
          </Card>
          <Card title="Lists" description="One entry per line.">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Awards"><textarea name="awards" rows={9} defaultValue={s.awards.join('\n')} className={inputCls} /></Field>
              <div className="space-y-4">
                <Field label="Institution types"><textarea name="institutionTypes" rows={4} defaultValue={s.institutionTypes.join('\n')} className={inputCls} /></Field>
                <Field label="Unit types" hint="key | Label. Add your own, e.g. “region | Region”. Types in use can’t be removed."><textarea name="unitTypes" rows={5} defaultValue={s.unitTypes.map((t) => `${t[0]} | ${t[1]}`).join('\n')} className={`${inputCls} font-mono text-[12.5px]`} /></Field>
              </div>
            </div>
          </Card>
          <SubmitButton>Save settings</SubmitButton>
        </ActionForm>
        <div className="space-y-5">
          <Card title="Connections">
            <DefList items={[['Email', mailConfigured() ? 'Connected (Resend)' : 'Not set up'], ['File storage', storageName()], ['Portal address', `${siteUrl()}/portal`], ['Application form', `${siteUrl()}/ambassadors/apply`]]} />
            {!mailConfigured() && <div className="mt-4"><Notice tone="warn">Without RESEND_API_KEY and MAIL_FROM no emails are sent. Temporary passwords are then shown to the admin who creates the account.</Notice></div>}
          </Card>
          <Card title="This is a module"><p className="text-[13.5px] leading-relaxed text-paper/65">Everything about the programme lives in <code>modules/ambassadors</code> and in database collections starting with <code>amb_</code>. <code>modules/ambassadors/README.md</code> explains how to remove it from this site or run it on its own.</p></Card>
        </div>
      </div>
    </>
  );
}
