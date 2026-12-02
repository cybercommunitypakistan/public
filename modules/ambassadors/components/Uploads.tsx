// =============================================================================
// FILE: modules/ambassadors/components/Uploads.tsx — photo, evidence and asset uploads (browser)
// The server re-checks everything (real file type, size, owner); this only makes it pleasant.
// =============================================================================
'use client';

import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { buttonCls, inputCls } from '@/components/admin/ui';

async function post(url: string, file: Blob, name: string): Promise<{ ok: true; key?: string; name?: string; url?: string } | { ok: false; error: string }> {
  const fd = new FormData(); fd.append('file', file, name);
  try {
    const res = await fetch(url, { method: 'POST', body: fd });
    const data = await res.json().catch(() => ({}));
    return res.ok ? { ok: true, ...data } : { ok: false, error: data.error || `Upload failed (${res.status}).` };
  } catch { return { ok: false, error: 'No connection. Check your internet and try again.' }; }
}

/** Crops the picture to a centred square, shrinks it to 640px JPEG in the browser, then uploads. */
export function PhotoUpload({ current, name }: { current: string | null; name: string }) {
  const [src, setSrc] = useState(current);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const router = useRouter();
  async function pick(file: File) {
    setErr('');
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return setErr('Choose a JPG or PNG picture.');
    if (file.size > 15 * 1024 * 1024) return setErr('That picture is larger than 15 MB.');
    setBusy(true);
    try {
      const img = await createImageBitmap(file);
      const side = Math.min(img.width, img.height);
      if (side < 200) { setErr('That picture is too small. Use one that is at least 200 × 200 pixels.'); return; }
      const c = document.createElement('canvas'); c.width = c.height = Math.min(640, side);
      c.getContext('2d')!.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, c.width, c.height);
      const blob = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/jpeg', 0.88));
      if (!blob) { setErr('This picture could not be read. Try another one.'); return; }
      const r = await post('/api/amb/photo', blob, 'photo.jpg');
      if (!r.ok) setErr(r.error); else { setSrc(r.url ?? null); router.refresh(); }
    } catch { setErr('This picture could not be read. Try another one.'); }
    finally { setBusy(false); if (input.current) input.current.value = ''; }
  }
  return (
    <div className="flex items-center gap-4">
      <div className="grid size-24 shrink-0 place-items-center overflow-hidden rounded-full border border-white/15 bg-white/[0.05] text-2xl font-bold text-paper/40">
        {src ? <img src={src} alt={`Profile photo of ${name}`} className="size-full object-cover" /> : (name[0] ?? '?').toUpperCase()}
      </div>
      <div className="min-w-0">
        <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" id="amb-photo" onChange={(e) => e.target.files?.[0] && pick(e.target.files[0])} />
        <label htmlFor="amb-photo" className={buttonCls('secondary', 'cursor-pointer')}>{busy ? 'Uploading…' : src ? 'Change photo' : 'Upload photo'}</label>
        <p className="mt-2 text-[12.5px] text-paper/50">A clear photo of your face. JPG or PNG. It is cropped to a square and shown to your team and the programme staff.</p>
        {err && <p role="alert" className="mt-1 text-[13px] text-rose">{err}</p>}
      </div>
    </div>
  );
}

type F = { key: string; name: string };
/** Links + up to 5 files. Posts `links` (text) and `files` (JSON) with the surrounding form. */
export function EvidenceInput({ links = '', files: initial = [], required }: { links?: string; files?: F[]; required?: boolean }) {
  const [files, setFiles] = useState<F[]>(initial);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  async function add(list: FileList) {
    setErr(''); setBusy(true);
    const next = [...files];
    for (const f of Array.from(list)) {
      if (next.length >= 5) { setErr('At most 5 files.'); break; }
      if (f.size > 4 * 1024 * 1024) { setErr(`${f.name} is larger than 4 MB. Share it as a link instead.`); continue; }
      const r = await post('/api/amb/file', f, f.name);
      if (r.ok && r.key) next.push({ key: r.key, name: r.name ?? f.name }); else if (!r.ok) setErr(`${f.name}: ${r.error}`);
    }
    setFiles(next); setBusy(false);
  }
  return (
    <div>
      <span className="mb-1.5 block text-[12.5px] font-medium text-paper/70">Proof{required ? ' (required)' : ''}</span>
      <textarea name="links" defaultValue={links} rows={2} placeholder="Links to posts, photos, a drive folder… one per line" className={inputCls} />
      <input type="hidden" name="files" value={JSON.stringify(files)} />
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <label className={buttonCls('secondary', 'cursor-pointer !py-1.5 text-[13px]')}>
          {busy ? 'Uploading…' : 'Attach photo or PDF'}
          <input type="file" multiple accept="image/jpeg,image/png,image/webp,application/pdf" className="sr-only" disabled={busy} onChange={(e) => { if (e.target.files?.length) void add(e.target.files); e.target.value = ''; }} />
        </label>
        {files.map((f) => (
          <span key={f.key} className="flex items-center gap-1.5 rounded-md border border-white/10 px-2 py-1 text-[12.5px] text-paper/75">
            {f.name}<button type="button" aria-label={`Remove ${f.name}`} className="text-paper/40 hover:text-rose" onClick={() => setFiles(files.filter((x) => x.key !== f.key))}>✕</button>
          </span>
        ))}
      </div>
      <p className="mt-1.5 text-[12px] text-paper/45">JPG, PNG or PDF, up to 4 MB each.</p>
      {err && <p role="alert" className="mt-1 text-[13px] text-rose">{err}</p>}
    </div>
  );
}

/** Admin: upload a file for an asset. Posts `fileKey` + `fileName` with the surrounding form. */
export function AssetFile() {
  const [file, setFile] = useState<F | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  return (
    <div>
      <input type="hidden" name="fileKey" value={file?.key ?? ''} /><input type="hidden" name="fileName" value={file?.name ?? ''} />
      <label className={buttonCls('secondary', 'cursor-pointer !py-1.5 text-[13px]')}>
        {busy ? 'Uploading…' : file ? `✓ ${file.name} — replace` : 'Upload a PDF or image'}
        <input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" className="sr-only" disabled={busy} onChange={async (e) => {
          const f = e.target.files?.[0]; e.target.value = ''; if (!f) return;
          setErr(''); if (f.size > 4 * 1024 * 1024) return setErr('Larger than 4 MB. Put big files (zip, slides, video) on a drive and paste the link instead.');
          setBusy(true); const r = await post('/api/amb/file?for=asset', f, f.name); setBusy(false);
          if (r.ok && r.key) setFile({ key: r.key, name: r.name ?? f.name }); else if (!r.ok) setErr(r.error);
        }} />
      </label>
      {err && <p role="alert" className="mt-1 text-[13px] text-rose">{err}</p>}
    </div>
  );
}
