// FILE: modules/ambassadors/admin/Comms.tsx — announcements to members and the asset library
import { requirePermission } from '@/lib/auth/guard';
import { db } from '@/lib/db';
import { Badge, Card, EmptyState, Field, PageHeader, fmtDate, inputCls } from '@/components/admin/ui';
import ActionForm, { FieldError, SubmitButton } from '@/components/admin/ActionForm';
import ConfirmAction from '@/components/admin/ConfirmAction';
import { storageName } from '@/lib/files/store';
import { ASSET_CATEGORIES } from '../config';
import { Announcement, Asset } from '../models';
import { unitOptions } from '../service';
import { deleteAnnouncement, deleteAsset, saveAnnouncement, saveAsset } from '../actions/work';
import { fileUrl } from '../components/ui';
import { AssetFile } from '../components/Uploads';
import { TargetFields } from './Work';

export const metadata = { title: 'Announcements & assets' };

export default async function Comms() {
  await requirePermission('amb.review');
  await db.connect();
  const [anns, assets, units] = await Promise.all([Announcement.find().sort({ pinned: -1, createdAt: -1 }).limit(40).populate<{ units: { name: string }[] }>('units', 'name').lean(), Asset.find().sort({ category: 1, title: 1 }).lean(), unitOptions()]);
  return (
    <>
      <PageHeader eyebrow="Ambassador programme" title="Announcements & assets" description="Announcements appear in the portal and as a notification. Assets are the brand kit, templates, guides and letters ambassadors can download." />
      <div className="grid gap-5 lg:grid-cols-2">
        <div className="space-y-5">
          <Card title="New announcement">
            <ActionForm action={saveAnnouncement} resetOnSuccess className="space-y-3">
              <Field label="Title"><input name="title" required maxLength={160} className={inputCls} /><FieldError name="title" /></Field>
              <Field label="Message"><textarea name="body" required rows={4} maxLength={5000} className={inputCls} /><FieldError name="body" /></Field>
              <TargetFields units={units} />
              <p className="text-[12px] text-paper/45">“Specific people” only sends the notification; the announcement itself is visible to everyone.</p>
              <label className="flex items-center gap-2 text-[13.5px]"><input type="checkbox" name="pinned" /> Keep at the top</label>
              <SubmitButton pendingText="Posting…">Post announcement</SubmitButton>
            </ActionForm>
          </Card>
          <Card title="Posted" padded={false}>
            {anns.length ? <ul className="divide-y divide-white/[0.06]">{anns.map((a) => (
              <li key={String(a._id)} className="px-5 py-3.5">
                <div className="flex items-start justify-between gap-3"><p className="font-semibold">{a.pinned && '📌 '}{a.title}</p><ConfirmAction action={deleteAnnouncement.bind(null, String(a._id))} confirm="Remove this announcement from the portal?">Remove</ConfirmAction></div>
                <p className="mt-1 line-clamp-3 whitespace-pre-line text-[13.5px] text-paper/70">{a.body}</p>
                <p className="mt-1.5 text-[12px] text-paper/40">{a.author} · {fmtDate(a.createdAt, true)} · to {a.units.length ? a.units.map((u) => u.name).join(', ') : a.leadersOnly ? 'leaders' : a.secureHerOnly ? 'SecureHer' : 'everyone'}{a.units.length && a.secureHerOnly ? ' (SecureHer)' : ''}</p>
              </li>))}</ul> : <div className="p-5"><EmptyState title="No announcements yet" /></div>}
          </Card>
        </div>
        <div className="space-y-5">
          <Card title="Add an asset" description={`Small files (PDF or image, up to 4 MB) are stored in ${storageName()}. For big files, paste a link to your drive.`}>
            <ActionForm action={saveAsset} resetOnSuccess className="space-y-3">
              <Field label="Title"><input name="title" required maxLength={160} className={inputCls} /><FieldError name="title" /></Field>
              <Field label="Description (optional)"><input name="description" maxLength={600} className={inputCls} /></Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Category"><select name="category" className={inputCls}>{ASSET_CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select></Field>
                <Field label="Who can see it"><select name="audience" className={inputCls}><option value="all">All ambassadors</option><option value="leaders">Leaders only</option><option value="secureher">SecureHer only</option></select></Field>
              </div>
              <Field label="Link" hint="Google Drive, Canva, a web page…"><input name="url" placeholder="https://" maxLength={500} className={inputCls} /><FieldError name="url" /></Field>
              <AssetFile />
              <SubmitButton>Add asset</SubmitButton>
            </ActionForm>
          </Card>
          <Card title={`Library (${assets.length})`} padded={false}>
            {assets.length ? <ul className="divide-y divide-white/[0.06]">{assets.map((a) => (
              <li key={String(a._id)} className="flex items-start justify-between gap-3 px-5 py-3">
                <div className="min-w-0"><p className="font-medium">{a.title} {a.audience !== 'all' && <Badge tone="blue">{a.audience === 'leaders' ? 'Leaders' : 'SecureHer'}</Badge>}</p>
                  <p className="text-[12.5px] text-paper/50">{a.category}{a.description ? ` · ${a.description}` : ''}</p>
                  <p className="mt-1 flex flex-wrap gap-3 text-[12.5px]">{a.url && <a href={a.url} target="_blank" rel="noopener noreferrer" className="text-emerald-soft hover:underline">Open link ↗</a>}{a.fileKey && <a href={fileUrl(a.fileKey)} target="_blank" rel="noopener" className="text-emerald-soft hover:underline">{a.fileName || 'File'}</a>}</p></div>
                <ConfirmAction action={deleteAsset.bind(null, String(a._id))} confirm={`Remove “${a.title}” from the library?`}>Remove</ConfirmAction>
              </li>))}</ul> : <div className="p-5"><EmptyState title="The library is empty" body="Add your logo pack, presentation template, event checklist, letterhead…" /></div>}
          </Card>
        </div>
      </div>
    </>
  );
}
