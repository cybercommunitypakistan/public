// FILE: app/admin/(panel)/certificates/templates/[id]/page.tsx — one template: settings + designer ("new" creates one)
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requirePermission } from '@/lib/auth/guard';
import { db } from '@/lib/db';
import { Card, Field, LinkButton, PageHeader, inputCls } from '@/components/admin/ui';
import ActionForm, { FieldError, SubmitButton } from '@/components/admin/ActionForm';
import ConfirmAction from '@/components/admin/ConfirmAction';
import { isId } from '@/lib/admin/result';
import { CertTemplate, type ICertTemplate } from '@/modules/certificates/models';
import { deleteTemplate, duplicateTemplate, saveTemplate } from '@/modules/certificates/actions';
import { CERT_KINDS } from '@/modules/certificates/types';
import Designer from '@/modules/certificates/components/Designer';

export const metadata = { title: 'Certificate template' };

export default async function TemplatePage({ params }: { params: Promise<{ id: string }> }) {
  await requirePermission('certificates.manage');
  const { id } = await params;
  const isNew = id === 'new';
  if (!isNew && !isId(id)) notFound();
  await db.connect();
  const t = isNew ? null : await CertTemplate.findById(id).lean<ICertTemplate>();
  if (!isNew && !t) notFound();
  const back = <Link href="/admin/certificates/templates" className="hover:underline">← Templates</Link>;
  const settings = (
    <ActionForm action={saveTemplate} className="space-y-4">
      {t && <input type="hidden" name="id" value={id} />}
      <div className="grid gap-4 md:grid-cols-3">
        <Field label="Template name" hint="Only you see this."><input name="name" required maxLength={120} defaultValue={t?.name} className={inputCls} /><FieldError name="name" /></Field>
        <Field label="Type"><select name="kind" defaultValue={t?.kind ?? 'participation'} className={inputCls}>{CERT_KINDS.map((k) => <option key={k[0]} value={k[0]}>{k[1]}</option>)}</select></Field>
        <Field label="Title on the certificate" hint="Used as {title}. Empty = the type’s name. For awards: e.g. Ambassador of the Month."><input name="title" maxLength={120} defaultValue={t?.title} className={inputCls} /></Field>
        <Field label="ID prefix" hint="IDs look like CCP-PA-26-K7Q2XM."><input name="idPrefix" maxLength={8} defaultValue={t?.idPrefix ?? 'CCP'} className={inputCls} /><FieldError name="idPrefix" /></Field>
        <Field label="Authorised by" hint="Name and designation, shown on the verification page."><input name="signatory" maxLength={160} defaultValue={t?.signatory} className={inputCls} /></Field>
        <Field label="Valid for (months)" hint="0 = never expires."><input name="validMonths" type="number" min={0} max={240} defaultValue={t?.validMonths ?? 0} className={inputCls} /></Field>
      </div>
      {t && <label className="flex items-center gap-2 text-[13.5px]"><input type="checkbox" name="active" defaultChecked={t.active} /> Active (can be used to issue certificates)</label>}
      <SubmitButton>{t ? 'Save settings' : 'Create template'}</SubmitButton>
    </ActionForm>
  );
  if (!t) return (<><PageHeader eyebrow={back} title="New template" description="Step 1 of 3: name it. Next you upload the picture and place the fields." /><Card>{settings}</Card></>);
  return (
    <>
      <PageHeader eyebrow={back} title={t.name}
        actions={<>{t.w > 0 && t.design.fields.length > 0 && t.active && <LinkButton variant="secondary" href={`/admin/certificates/issue?template=${id}`}>Issue from this</LinkButton>}
          <ConfirmAction action={duplicateTemplate.bind(null, id)} variant="secondary" redirectTo="/admin/certificates/templates">Duplicate</ConfirmAction>
          <ConfirmAction action={deleteTemplate.bind(null, id)} confirm={`Delete “${t.name}”? Only possible when no certificate was issued from it.`} redirectTo="/admin/certificates/templates">Delete</ConfirmAction></>} />
      <div className="space-y-5">
        <Card title="Settings">{settings}</Card>
        <Card title="Design"><Designer id={id} initial={{ fields: t.design?.fields ?? [] }} picture={t.w ? { w: t.w, h: t.h, v: t.bgV } : null} canEdit /></Card>
      </div>
    </>
  );
}
