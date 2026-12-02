// FILE: modules/ambassadors/portal/Assets.tsx — brand kit, templates and guides for ambassadors
import { Badge, Card, EmptyState, PageHeader } from '@/components/admin/ui';
import { requireMe } from '../access';
import { Asset } from '../models';
import { fileUrl } from '../components/ui';

export const metadata = { title: 'Assets' };

export default async function Assets() {
  const me = await requireMe();
  const audience: ('all' | 'leaders' | 'secureher')[] = ['all', ...(me.isLeader ? ['leaders' as const] : []), ...(me.member.secureHer ? ['secureher' as const] : [])];
  const assets = await Asset.find({ audience: { $in: audience } }).sort({ category: 1, title: 1 }).lean();
  const cats = [...new Set(assets.map((a) => a.category || 'Other'))];
  return (
    <>
      <PageHeader eyebrow="Programme" title="Assets" description="Official material you can use when you represent CCP: logos, templates, presentations, letters and guides. Please use these instead of making your own versions." />
      {assets.length ? <div className="space-y-5">{cats.map((c) => (
        <Card key={c} title={c} padded={false}><ul className="divide-y divide-white/[0.06]">{assets.filter((a) => (a.category || 'Other') === c).map((a) => (
          <li key={String(a._id)} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5">
            <div className="min-w-0"><p className="text-[14.5px] font-medium">{a.title} {a.audience === 'leaders' && <Badge tone="blue">Leaders</Badge>}{a.audience === 'secureher' && <Badge tone="blue">SecureHer</Badge>}</p>{a.description && <p className="text-[13px] text-paper/55">{a.description}</p>}</div>
            <div className="flex shrink-0 gap-2">
              {a.fileKey && <a href={fileUrl(a.fileKey)} target="_blank" rel="noopener" className="rounded-lg border border-white/12 px-3 py-1.5 text-[13px] font-semibold hover:bg-white/[0.06]">Download</a>}
              {a.url && <a href={a.url} target="_blank" rel="noopener noreferrer" className="rounded-lg border border-white/12 px-3 py-1.5 text-[13px] font-semibold hover:bg-white/[0.06]">Open ↗</a>}
            </div>
          </li>))}</ul></Card>))}</div>
        : <Card><EmptyState title="No assets yet" body="The programme team has not added any material yet." /></Card>}
    </>
  );
}
