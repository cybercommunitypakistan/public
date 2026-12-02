// FILE: app/admin/(panel)/certificates/page.tsx — every issued certificate
import Link from 'next/link';
import { can, requirePermission } from '@/lib/auth/guard';
import { db } from '@/lib/db';
import { Badge, Card, EmptyState, LinkButton, PageHeader, Table, Td, fmtDate, inputCls } from '@/components/admin/ui';
import { FilterBar, PAGE_SIZE, Pagination, Search, Select, Stat, pageOf } from '@/components/admin/kit';
import { BulkForm, RowCheck } from '@/components/admin/Bulk';
import { Certificate, CertTemplate } from '@/modules/certificates/models';
import { certFilter } from '@/modules/certificates/query';
import { certBulk } from '@/modules/certificates/actions';
import { CERT_KINDS, kindLabel } from '@/modules/certificates/types';
import { storageName } from '@/lib/files/store';

export const metadata = { title: 'Certificates' };

export default async function CertificatesPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requirePermission('certificates.view');
  const sp = await searchParams;
  const page = pageOf(sp.page), filter = certFilter(sp);
  await db.connect();
  const [rows, total, issued, revoked, problems, templates] = await Promise.all([
    Certificate.find(filter).sort({ createdAt: -1 }).skip((page - 1) * PAGE_SIZE).limit(PAGE_SIZE).lean(),
    Certificate.countDocuments(filter),
    Certificate.countDocuments({ status: 'issued' }), Certificate.countDocuments({ status: 'revoked' }),
    Certificate.countDocuments({ $or: [{ fileKey: null }, { emailError: { $ne: '' } }] }),
    CertTemplate.find().select('name').sort({ name: 1 }).lean(),
  ]);
  const qs = new URLSearchParams(Object.entries(sp).filter(([k, v]) => v && k !== 'page') as [string, string][]).toString();
  return (
    <>
      <PageHeader eyebrow="Certificates" title="Issued certificates" description={`Every certificate has a public verification page at /verify. Files are stored in: ${storageName()}.`}
        actions={<>
          <a href={`/api/cert/export${qs ? `?${qs}` : ''}`} className="rounded-lg border border-white/12 px-3.5 py-2 text-[13.5px] font-semibold hover:bg-white/[0.06]">Export CSV</a>
          {can(user, 'certificates.issue') && <LinkButton href="/admin/certificates/issue">Issue certificates</LinkButton>}
        </>} />
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Valid" value={issued} href="/admin/certificates?status=issued" />
        <Stat label="Revoked" value={revoked} href="/admin/certificates?status=revoked" />
        <Stat label="Need attention" value={problems} hint="file not stored or email failed" href="/admin/certificates?problem=1" tone={problems ? 'warn' : undefined} />
        <Stat label="Templates" value={templates.length} href="/admin/certificates/templates" />
      </div>
      <FilterBar reset="/admin/certificates">
        <Search defaultValue={sp.q} placeholder="Name, email, ID or event" />
        <Select name="status" label="Status" value={sp.status} options={[['issued', 'Valid'], ['revoked', 'Revoked']]} />
        <Select name="kind" label="Type" value={sp.kind} options={CERT_KINDS.map((k) => [k[0], k[1]] as [string, string])} />
        <Select name="template" label="Template" value={sp.template} options={templates.map((t) => [String(t._id), t.name] as [string, string])} />
        {sp.batch && <input type="hidden" name="batch" value={sp.batch} />}
      </FilterBar>
      {sp.batch && <p className="mb-3 text-[13px] text-paper/60">Showing one bulk issue. <Link href="/admin/certificates" className="text-emerald-soft underline">Show all</Link></p>}
      <Card padded={false}>
        {rows.length ? (
          <BulkForm action={certBulk}
            actions={can(user, 'certificates.issue') ? [['email', 'Email to recipient'], ['revoke', 'Revoke', 'Revoke {n} certificate(s)? Their verification page will say “revoked”.'], ['restore', 'Restore']] : []}
            extra={can(user, 'certificates.issue') ? <input name="reason" placeholder="Reason (when revoking)" aria-label="Reason for revoking" maxLength={300} className={`${inputCls} !w-auto min-w-[200px] !py-1.5 text-[13px]`} /> : null}>
            <Table head={['', 'Recipient', 'Certificate', 'ID', 'Issued', 'Status', 'Email']}>
              {rows.map((c) => (
                <tr key={String(c._id)} className="hover:bg-white/[0.03]">
                  <Td className="w-8"><RowCheck id={String(c._id)} label={c.certId} /></Td>
                  <Td><Link href={`/admin/certificates/${c.certId}`} className="font-medium text-paper hover:text-emerald-soft">{c.recipientName}</Link><span className="block text-[12px] text-paper/45">{c.recipientEmail || 'no email'}</span></Td>
                  <Td>{c.title || kindLabel(c.kind)}<span className="block text-[12px] text-paper/45">{c.values?.event}</span></Td>
                  <Td className="whitespace-nowrap font-mono text-[12.5px]">{c.certId}</Td>
                  <Td className="whitespace-nowrap text-paper/60">{fmtDate(c.issuedAt)}</Td>
                  <Td>{c.status === 'revoked' ? <Badge tone="red">Revoked</Badge> : c.expiresAt && c.expiresAt < new Date() ? <Badge tone="amber">Expired</Badge> : <Badge tone="green">Valid</Badge>}{!c.fileKey && <span className="mt-1 block"><Badge tone="amber">File not stored</Badge></span>}</Td>
                  <Td className="text-[12.5px]">{c.emailedAt ? <span className="text-paper/60">Sent {fmtDate(c.emailedAt)}</span> : c.emailError ? <span className="text-rose" title={c.emailError}>Failed</span> : <span className="text-paper/35">Not sent</span>}</Td>
                </tr>
              ))}
            </Table>
          </BulkForm>
        ) : <div className="p-5"><EmptyState title={total === 0 && !Object.keys(sp).length ? 'No certificates yet' : 'Nothing matches these filters'} body="Create a template, then issue one certificate or a whole sheet at once." action={can(user, 'certificates.issue') ? <LinkButton href="/admin/certificates/issue">Issue certificates</LinkButton> : undefined} /></div>}
        <Pagination page={page} pages={Math.ceil(total / PAGE_SIZE)} total={total} params={sp} path="/admin/certificates" />
      </Card>
    </>
  );
}
