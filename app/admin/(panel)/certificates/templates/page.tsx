// FILE: app/admin/(panel)/certificates/templates/page.tsx — certificate templates
import Link from 'next/link';
import { requirePermission } from '@/lib/auth/guard';
import { db } from '@/lib/db';
import { Badge, Card, EmptyState, LinkButton, PageHeader } from '@/components/admin/ui';
import { Certificate, CertTemplate } from '@/modules/certificates/models';
import { kindLabel } from '@/modules/certificates/types';

export const metadata = { title: 'Certificate templates' };

export default async function TemplatesPage() {
  await requirePermission('certificates.manage');
  await db.connect();
  const [list, counts] = await Promise.all([CertTemplate.find().sort({ active: -1, name: 1 }).lean(), Certificate.aggregate<{ _id: unknown; n: number }>([{ $group: { _id: '$template', n: { $sum: 1 } } }])]);
  const n = new Map(counts.map((c) => [String(c._id), c.n]));
  return (
    <>
      <PageHeader eyebrow="Certificates" title="Templates" description="A template is your certificate picture plus the places where the name, the ID, the date, signatures and the QR code go. Make one per kind of certificate or award."
        actions={<LinkButton href="/admin/certificates/templates/new">New template</LinkButton>} />
      {list.length ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {list.map((t) => (
            <Link key={String(t._id)} href={`/admin/certificates/templates/${t._id}`} className="block overflow-hidden rounded-xl border border-white/[0.08] bg-ink-2 hover:border-emerald/50">
              <div className="grid aspect-[1.414] place-items-center bg-white/[0.04]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {t.bgKey ? <img src={`/api/cert/template/${t._id}/image?v=${t.bgV}`} alt="" loading="lazy" className="size-full object-contain" /> : <span className="text-[13px] text-paper/40">No picture yet</span>}
              </div>
              <div className="p-4">
                <p className="flex items-center justify-between gap-2 font-semibold">{t.name}{!t.active && <Badge>Off</Badge>}</p>
                <p className="mt-0.5 text-[12.5px] text-paper/50">{kindLabel(t.kind)} · {t.design?.fields?.length ?? 0} field(s) · {n.get(String(t._id)) ?? 0} issued</p>
              </div>
            </Link>
          ))}
        </div>
      ) : <Card><EmptyState title="No templates yet" body="Create your first template: give it a name, upload the certificate picture, then mark where the name and the other details go." action={<LinkButton href="/admin/certificates/templates/new">New template</LinkButton>} /></Card>}
    </>
  );
}
