// FILE: app/admin/(panel)/certificates/[certId]/page.tsx — one issued certificate
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { can, requirePermission } from '@/lib/auth/guard';
import { db } from '@/lib/db';
import { Badge, Card, Field, PageHeader, fmtDate, inputCls } from '@/components/admin/ui';
import { DefList, Notice } from '@/components/admin/kit';
import ActionForm, { FieldError, SubmitButton } from '@/components/admin/ActionForm';
import ConfirmAction from '@/components/admin/ConfirmAction';
import { Certificate, CertLookup } from '@/modules/certificates/models';
import { emailOne, setRevoked } from '@/modules/certificates/actions';
import { CERT_ID_RE, verifyUrl } from '@/modules/certificates/service';
import { kindLabel } from '@/modules/certificates/types';

export const metadata = { title: 'Certificate' };

export default async function CertificatePage({ params }: { params: Promise<{ certId: string }> }) {
  const user = await requirePermission('certificates.view');
  const certId = (await params).certId.toUpperCase();
  if (!CERT_ID_RE.test(certId)) notFound();
  await db.connect();
  const c = await Certificate.findOne({ certId }).lean();
  if (!c) notFound();
  const checks = await CertLookup.countDocuments({ certId, found: true });
  const issue = can(user, 'certificates.issue'), revoked = c.status === 'revoked', expired = Boolean(c.expiresAt && c.expiresAt < new Date());
  return (
    <>
      <PageHeader eyebrow={<Link href="/admin/certificates" className="hover:underline">← Certificates</Link>} title={c.recipientName} description={`${c.title || kindLabel(c.kind)} · ${c.certId}`}
        actions={<>{revoked ? <Badge tone="red">Revoked</Badge> : expired ? <Badge tone="amber">Expired</Badge> : <Badge tone="green">Valid</Badge>}
          {!revoked && <a href={`/api/cert/file/${c.certId}`} target="_blank" rel="noopener" className="rounded-lg border border-white/12 px-3.5 py-2 text-[13.5px] font-semibold hover:bg-white/[0.06]">Open PDF</a>}
          <a href={`/verify/${c.certId}`} target="_blank" rel="noopener" className="rounded-lg border border-white/12 px-3.5 py-2 text-[13.5px] font-semibold hover:bg-white/[0.06]">Public page ↗</a></>} />
      {!c.fileKey && !revoked && <Notice tone="warn">The PDF of this certificate is not in storage. The certificate is still valid; the file is created again from the template whenever someone opens it.</Notice>}
      {c.emailError && <Notice tone="warn">Last email attempt failed: {c.emailError}</Notice>}
      <div className="grid gap-5 lg:grid-cols-3">
        <Card title="Details" className="lg:col-span-2">
          <DefList items={[['Certificate ID', <span key="i" className="font-mono">{c.certId}</span>], ['Recipient', c.recipientName], ['Email', c.recipientEmail || 'none'], ['Certificate', c.title || kindLabel(c.kind)], ['Event', c.values?.event], ['Event date', c.values?.date],
            ['Designation', c.values?.designation], ['Ambassador ID', c.values?.ambassador_id], ['Issued', fmtDate(c.issuedAt, true)], ['Issued by', c.issuedBy], ['Expires', c.expiresAt ? fmtDate(c.expiresAt) : 'Never'], ['Authorised by', c.signatory], ['Template', c.templateName],
            ['Emailed', c.emailedAt ? fmtDate(c.emailedAt, true) : 'Not sent'], ['Verified by the public', `${checks} time(s) in the last 90 days`], ['Verification link', <span key="v" className="break-all font-mono text-[12.5px]">{verifyUrl(c.certId)}</span>],
            ...(revoked ? [['Revoked', `${fmtDate(c.revokedAt, true)} by ${c.revokedBy}`] as [string, string], ['Reason', c.revokedReason] as [string, string]] : [])]} />
        </Card>
        {issue && (
          <div className="space-y-5">
            {!revoked && <Card title="Email"><p className="mb-3 text-[13.5px] text-paper/65">Sends the PDF and the verification link to {c.recipientEmail || 'the recipient (no email on record)'}.</p>
              <ConfirmAction action={emailOne.bind(null, String(c._id))} variant="secondary">{c.emailedAt ? 'Send again' : 'Send now'}</ConfirmAction></Card>}
            <Card title={revoked ? 'Restore' : 'Revoke'} description={revoked ? 'Makes the certificate valid again.' : 'The record is kept, but the public page says it was revoked and the PDF can no longer be downloaded.'}>
              <ActionForm action={setRevoked} className="space-y-3">
                <input type="hidden" name="id" value={String(c._id)} /><input type="hidden" name="do" value={revoked ? 'restore' : 'revoke'} />
                {!revoked && <Field label="Reason" hint="Shown on the public verification page."><input name="reason" maxLength={300} className={inputCls} /><FieldError name="reason" /></Field>}
                <SubmitButton variant={revoked ? 'secondary' : 'danger'}>{revoked ? 'Restore certificate' : 'Revoke certificate'}</SubmitButton>
              </ActionForm>
            </Card>
          </div>
        )}
      </div>
    </>
  );
}
