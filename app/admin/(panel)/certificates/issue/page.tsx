// FILE: app/admin/(panel)/certificates/issue/page.tsx — issue one certificate or a whole sheet
import { requirePermission } from '@/lib/auth/guard';
import { db } from '@/lib/db';
import { Card, LinkButton, PageHeader } from '@/components/admin/ui';
import { Notice } from '@/components/admin/kit';
import { mailConfigured } from '@/lib/mail';
import { CertTemplate, type ICertTemplate } from '@/modules/certificates/models';
import { usedKeys } from '@/modules/certificates/types';
import IssueTools from '@/modules/certificates/components/IssueTools';

export const metadata = { title: 'Issue certificates' };

export default async function IssuePage({ searchParams }: { searchParams: Promise<{ template?: string }> }) {
  await requirePermission('certificates.issue');
  const { template } = await searchParams;
  await db.connect();
  const list = await CertTemplate.find({ active: true, w: { $gt: 0 } }).sort({ name: 1 }).lean<ICertTemplate[]>();
  const usable = list.filter((t) => t.design?.fields?.length);
  return (
    <>
      <PageHeader eyebrow="Certificates" title="Issue certificates" description="Each certificate gets its own ID, a PDF and a public verification page. It shows up in the recipient’s portal if they are an ambassador, and can be emailed."
        actions={<LinkButton variant="secondary" href="/admin/certificates/templates">Templates</LinkButton>} />
      {!mailConfigured() && <Notice tone="warn">Email is not set up (RESEND_API_KEY and MAIL_FROM), so certificates can’t be emailed yet. You can still issue them and share the verify link or the PDF.</Notice>}
      <Card><IssueTools templates={usable.map((t) => ({ id: String(t._id), name: t.name, title: t.title, keys: usedKeys(t.design) }))} mail={mailConfigured()} preset={template} /></Card>
    </>
  );
}
