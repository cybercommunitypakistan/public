// FILE: modules/ambassadors/admin/Designations.tsx — job titles and what each one may do in the portal
import { requirePermission } from '@/lib/auth/guard';
import { db } from '@/lib/db';
import { Badge, Card, Field, PageHeader, inputCls } from '@/components/admin/ui';
import { Notice } from '@/components/admin/kit';
import ActionForm, { FieldError, SubmitButton } from '@/components/admin/ActionForm';
import ConfirmAction from '@/components/admin/ConfirmAction';
import { CAPABILITIES } from '../config';
import { Appointment, Designation, type IDesignation } from '../models';
import { getSettings } from '../service';
import { deleteDesignation, saveDesignation } from '../actions/structure';
import { SecureHerTag } from '../components/ui';

export const metadata = { title: 'Designations' };

function Form({ d, unitTypes, tiers }: { d?: IDesignation; unitTypes: [string, string][]; tiers: string[] }) {
  return (
    <ActionForm action={saveDesignation} resetOnSuccess={!d} className="space-y-4">
      {d && <input type="hidden" name="id" value={String(d._id)} />}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Title"><input name="name" required defaultValue={d?.name} maxLength={80} className={inputCls} /><FieldError name="name" /></Field>
        <Field label="Group" hint="Only for sorting, e.g. “City leadership”."><input name="tier" defaultValue={d?.tier} list="amb-tiers" maxLength={60} className={inputCls} /><datalist id="amb-tiers">{tiers.map((t) => <option key={t} value={t} />)}</datalist></Field>
        <Field label="Wing" hint="SecureHer roles only reach SecureHer members."><select name="wing" defaultValue={d?.wing ?? 'ccp'} className={inputCls}><option value="ccp">CCP (everyone)</option><option value="secureher">SecureHer (women’s wing)</option></select></Field>
        <Field label="Order" hint="Lower numbers are listed first."><input name="order" type="number" min={0} max={999} defaultValue={d?.order ?? 100} className={inputCls} /></Field>
      </div>
      <Field label="Responsibilities" hint="Shown to the person holding it, in their portal."><textarea name="responsibilities" rows={2} maxLength={1200} defaultValue={d?.responsibilities} className={inputCls} /></Field>
      <fieldset><legend className="mb-1.5 text-[12.5px] font-medium text-paper/70">Can be held in</legend>
        <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-[13px]">{unitTypes.map((t) => <label key={t[0]} className="flex items-center gap-1.5"><input type="checkbox" name="unitTypes" value={t[0]} defaultChecked={d?.unitTypes.includes(t[0])} /> {t[1]}</label>)}</div>
        <p className="mt-1 text-[12px] text-paper/40">Nothing ticked = any kind of unit.</p></fieldset>
      <fieldset><legend className="mb-1.5 text-[12.5px] font-medium text-paper/70">What the holder can do in the portal — inside their unit and everything below it</legend>
        <div className="grid gap-1.5 text-[13px] sm:grid-cols-2">{Object.entries(CAPABILITIES).map(([k, l]) => <label key={k} className="flex items-start gap-1.5"><input type="checkbox" name="capabilities" value={k} defaultChecked={d?.capabilities.includes(k)} className="mt-0.5" /> {l}</label>)}</div></fieldset>
      <div className="flex flex-wrap gap-x-5 gap-y-1.5 text-[13px]">
        <label className="flex items-center gap-1.5"><input type="checkbox" name="isLead" defaultChecked={d?.isLead} /> Head of the unit (one per unit; members report to them)</label>
        <label className="flex items-center gap-1.5"><input type="checkbox" name="active" defaultChecked={d?.active ?? true} /> Active</label>
      </div>
      <SubmitButton variant={d ? 'secondary' : 'primary'}>{d ? 'Save' : 'Create designation'}</SubmitButton>
    </ActionForm>
  );
}

export default async function Designations() {
  await requirePermission('amb.structure');
  await db.connect();
  const [settings, list, holders] = await Promise.all([getSettings(), Designation.find().sort({ order: 1, name: 1 }).lean<IDesignation[]>(), Appointment.aggregate<{ _id: unknown; n: number }>([{ $match: { status: 'active' } }, { $group: { _id: '$designation', n: { $sum: 1 } } }])]);
  const n = new Map(holders.map((h) => [String(h._id), h.n]));
  const tiers = [...new Set(list.map((d) => d.tier))];
  return (
    <>
      <PageHeader eyebrow="Ambassador programme" title="Designations" description="A designation is a title. Its rights are the boxes you tick here — nothing depends on what the title is called, so you can rename, add or retire roles freely." />
      {!list.length && <Notice tone="warn">No designations yet. Run <code>pnpm amb:seed</code> once to create the standard CCP roles (Director of CAR … Campus Captain … SecureHer representatives).</Notice>}
      <div className="space-y-6">
        {tiers.map((tier) => (
          <Card key={tier} title={tier} padded={false}>
            {list.filter((d) => d.tier === tier).map((d) => (
              <details key={String(d._id)} className="border-t border-white/[0.06] first:border-t-0">
                <summary className="flex cursor-pointer flex-wrap items-center gap-x-3 gap-y-1 px-5 py-3 hover:bg-white/[0.02]">
                  <span className="font-semibold">{d.name}</span>{d.wing === 'secureher' && <SecureHerTag />}{d.isLead && <Badge tone="blue">Head of unit</Badge>}{!d.active && <Badge>Off</Badge>}
                  <span className="ml-auto text-[12.5px] text-paper/50">{d.capabilities.length ? `${d.capabilities.length} portal right${d.capabilities.length === 1 ? '' : 's'}` : 'no leadership rights'} · {n.get(String(d._id)) ?? 0} holder(s)</span>
                </summary>
                <div className="border-t border-white/[0.06] bg-white/[0.015] px-5 py-4">
                  <Form d={d} unitTypes={settings.unitTypes} tiers={tiers} />
                  {d.slug !== 'ambassador' && <div className="mt-3"><ConfirmAction action={deleteDesignation.bind(null, String(d._id))} confirm={`Delete “${d.name}”? Only possible when nobody has ever held it.`}>Delete</ConfirmAction></div>}
                </div>
              </details>
            ))}
          </Card>
        ))}
        <Card title="New designation"><Form unitTypes={settings.unitTypes} tiers={tiers} /></Card>
      </div>
    </>
  );
}
