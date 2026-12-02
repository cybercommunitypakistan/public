// =============================================================================
// FILE: modules/certificates/components/Designer.tsx — place fields on the certificate picture
// Drag a box to move it, drag its corner to resize. Arrow keys nudge, Delete
// removes, Ctrl+Z undoes. Every change is saved by itself. The preview uses the
// same fonts and the same fitting rule as the PDF, so what you see is what prints.
// =============================================================================
'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { buttonCls, inputCls } from '@/components/admin/ui';
import { saveDesign } from '../actions';
import { FONTS, LONG_NAME, PLACEHOLDERS, fill, layoutText, type Design, type Field } from '../types';

const SAMPLE: Record<string, string> = Object.fromEntries(PLACEHOLDERS.map((p) => [p[0], p[2]]));
const uid = () => Math.random().toString(36).slice(2, 10);
const base = (o: Partial<Field>): Field => ({ id: uid(), type: 'text', x: 0.2, y: 0.42, w: 0.6, h: 0.09, text: '', font: 'montserrat-400', size: 0.03, color: '#0b1b2b', align: 'center', upper: false, wrap: false, hasImage: false, ...o });
const PRESETS: [string, () => Field][] = [
  ['Name', () => base({ text: '{name}', font: 'great-vibes-400', size: 0.085, h: 0.13, y: 0.4 })],
  ['Certificate ID', () => base({ text: 'Certificate ID: {cert_id}', size: 0.022, h: 0.05, y: 0.6, w: 0.5, x: 0.25 })],
  ['Event', () => base({ text: '{event}', font: 'montserrat-600', size: 0.028, h: 0.06, y: 0.66 })],
  ['Event date', () => base({ text: '{date}', size: 0.022, h: 0.05, y: 0.72, w: 0.4, x: 0.3 })],
  ['Issue date', () => base({ text: 'Issued on {issue_date}', size: 0.02, h: 0.05, y: 0.78, w: 0.4, x: 0.3 })],
  ['Title', () => base({ text: '{title}', font: 'cinzel-700', size: 0.04, h: 0.08, y: 0.24, upper: true })],
  ['Designation', () => base({ text: '{designation}', size: 0.024, h: 0.05, y: 0.56, w: 0.4, x: 0.3 })],
  ['Ambassador ID', () => base({ text: 'Ambassador ID: {ambassador_id}', size: 0.02, h: 0.05, y: 0.84, w: 0.4, x: 0.3 })],
  ['Sentence', () => base({ text: 'for taking part in {event} held on {date}.', size: 0.024, h: 0.12, y: 0.56, wrap: true })],
  ['Own text', () => base({ text: 'Your text', size: 0.024, h: 0.05, w: 0.3, x: 0.35 })],
  ['Signature / logo', () => base({ type: 'image', w: 0.18, h: 0.1, x: 0.1, y: 0.76 })],
  ['QR code', () => base({ type: 'qr', w: 0.1, h: 0.14, x: 0.86, y: 0.8 })],
];

const loaded = new Map<string, Promise<void>>();
const loadFont = (key: string) => {
  if (!loaded.has(key)) loaded.set(key, new FontFace(`cert-${key}`, `url(/api/cert/fonts/${key})`).load().then((f) => { document.fonts.add(f); }).catch(() => undefined));
  return loaded.get(key)!;
};
let ctx: CanvasRenderingContext2D | null = null;
const measure = (font: string) => (t: string) => { ctx ??= document.createElement('canvas').getContext('2d'); if (!ctx) return t.length * 0.5; ctx.font = `100px "cert-${font}"`; return ctx.measureText(t).width / 100; };

/** Shrinks big photos in the browser so the upload stays small; JPEG for pictures, PNG kept for signatures (transparency). */
async function prepare(file: File, max: number, png: boolean): Promise<Blob> {
  const img = await createImageBitmap(file);
  const s = Math.min(1, max / Math.max(img.width, img.height));
  if (s === 1 && file.size < 3_500_000 && (png ? file.type === 'image/png' : file.type === 'image/jpeg')) return file;
  const c = document.createElement('canvas'); c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
  const g = c.getContext('2d')!; if (!png) { g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); } g.drawImage(img, 0, 0, c.width, c.height);
  const blob = await new Promise<Blob | null>((r) => c.toBlob(r, png ? 'image/png' : 'image/jpeg', 0.92));
  if (!blob) throw new Error('unreadable'); return blob;
}

export default function Designer({ id, initial, picture, canEdit }: { id: string; initial: Design; picture: { w: number; h: number; v: number } | null; canEdit: boolean }) {
  const [fields, setFields] = useState<Field[]>(initial.fields ?? []);
  const [pic, setPic] = useState(picture);
  const [sel, setSel] = useState<string | null>(null);
  const [long, setLong] = useState(false);
  const [boxes, setBoxes] = useState(true);
  const [status, setStatus] = useState<'saved' | 'saving' | 'unsaved' | 'error'>('saved');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [, tick] = useState(0);
  const [qr, setQr] = useState('');
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [imgV, setImgV] = useState(0);
  const stage = useRef<HTMLDivElement>(null);
  const history = useRef<Field[][]>([]);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef(fields); latest.current = fields;
  const current = fields.find((f) => f.id === sel) ?? null;

  useEffect(() => { QRCode.toDataURL('https://example.com/verify/SAMPLE', { margin: 2, width: 240 }).then(setQr).catch(() => undefined); }, []);
  useEffect(() => { Promise.all([...new Set(fields.filter((f) => f.type === 'text').map((f) => f.font))].map(loadFont)).then(() => tick((n) => n + 1)); }, [fields]);
  useEffect(() => {
    const el = stage.current; if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight })); ro.observe(el); return () => ro.disconnect();
  }, [pic]);

  const save = useCallback(async () => {
    setStatus('saving');
    const r = await saveDesign(id, { fields: latest.current }).catch(() => null);
    if (r?.ok) setStatus('saved'); else { setStatus('error'); setMsg(r?.error ?? 'Could not save. Check your connection — your changes are still on this screen.'); }
  }, [id]);
  const change = useCallback((next: Field[], record = true) => {
    if (!canEdit) return;
    if (record) { history.current.push(latest.current); if (history.current.length > 60) history.current.shift(); }
    setFields(next); setStatus('unsaved'); setMsg('');
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(save, 900);
  }, [canEdit, save]);
  const patch = (fid: string, p: Partial<Field>, record = true) => change(latest.current.map((f) => (f.id === fid ? { ...f, ...p } : f)), record);
  const undo = () => { const prev = history.current.pop(); if (prev) change(prev, false); };
  useEffect(() => { const warn = (e: BeforeUnloadEvent) => { if (status === 'unsaved' || status === 'saving') e.preventDefault(); }; window.addEventListener('beforeunload', warn); return () => window.removeEventListener('beforeunload', warn); }, [status]);

  // drag / resize with pointer events (mouse, touch, pen)
  const drag = (e: React.PointerEvent, f: Field, mode: 'move' | 'size') => {
    if (!canEdit) return;
    e.preventDefault(); e.stopPropagation(); setSel(f.id);
    const rect = stage.current!.getBoundingClientRect(), sx = e.clientX, sy = e.clientY; let first = true;
    const move = (ev: PointerEvent) => {
      const dx = (ev.clientX - sx) / rect.width, dy = (ev.clientY - sy) / rect.height;
      const p = mode === 'move' ? { x: Math.min(1 - f.w, Math.max(0, f.x + dx)), y: Math.min(1 - f.h, Math.max(0, f.y + dy)) } : { w: Math.min(1 - f.x, Math.max(0.03, f.w + dx)), h: Math.min(1 - f.y, Math.max(0.025, f.h + dy)) };
      patch(f.id, p, first); first = false;
    };
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
  };
  const onKey = (e: React.KeyboardEvent) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); undo(); return; }
    if (!current || (e.target as HTMLElement).closest('input,textarea,select')) return;
    const step = e.shiftKey ? 0.01 : 0.002;
    const d: Record<string, Partial<Field>> = { ArrowLeft: { x: Math.max(0, current.x - step) }, ArrowRight: { x: Math.min(1 - current.w, current.x + step) }, ArrowUp: { y: Math.max(0, current.y - step) }, ArrowDown: { y: Math.min(1 - current.h, current.y + step) } };
    if (d[e.key]) { e.preventDefault(); patch(current.id, d[e.key]); }
    if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); change(fields.filter((f) => f.id !== current.id)); setSel(null); }
  };

  async function upload(file: File, field?: string) {
    setMsg(''); setBusy(true);
    try {
      if (!/^image\/(jpeg|png|webp)$/.test(file.type)) throw new Error('Choose a JPG or PNG picture.');
      const blob = await prepare(file, field ? 1400 : 3000, Boolean(field)).catch(() => { throw new Error('This picture could not be read. Try saving it again as JPG or PNG.'); });
      const fd = new FormData(); fd.append('file', blob, field ? 'image.png' : 'picture.jpg');
      const res = await fetch(`/api/cert/template/${id}/image${field ? `?field=${field}` : ''}`, { method: 'POST', body: fd }).catch(() => { throw new Error('No connection. Check your internet and try again.'); });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `Upload failed (${res.status}).`);
      if (field) { patch(field, { hasImage: true }); setImgV((v) => v + 1); } else setPic({ w: data.w, h: data.h, v: data.v });
    } catch (e) { setMsg(e instanceof Error ? e.message : 'Upload failed.'); }
    setBusy(false);
  }
  const preview = () => {
    const win = window.open('', '_blank');           // opened in the click itself, so pop-up blockers allow it
    (status === 'saved' ? Promise.resolve() : save()).then(() => { if (win) win.location.href = `/api/cert/template/${id}/preview${long ? '?long=1' : ''}`; });
  };

  if (!pic) {
    return (
      <div className="rounded-xl border border-dashed border-white/15 px-6 py-14 text-center">
        <p className="text-[15px] font-semibold">Upload the certificate picture</p>
        <p className="mx-auto mt-1 max-w-md text-[13px] text-paper/55">The finished design without any names on it, as JPG or PNG. Export it from Canva / Photoshop at full size (A4 landscape works best). Large pictures are made smaller automatically.</p>
        {canEdit && <label className={buttonCls('primary', 'mt-5 cursor-pointer')}>{busy ? 'Uploading…' : 'Choose picture'}<input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" disabled={busy} onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} /></label>}
        {msg && <p role="alert" className="mt-3 text-[13px] text-rose">{msg}</p>}
      </div>
    );
  }
  const values = { ...SAMPLE, ...(long ? { name: LONG_NAME } : {}) };
  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_330px]" onKeyDown={onKey}>
      <div className="min-w-0">
        <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-[13px]">
          <label className="flex items-center gap-1.5"><input type="checkbox" checked={long} onChange={(e) => setLong(e.target.checked)} /> Test a long name</label>
          <label className="flex items-center gap-1.5"><input type="checkbox" checked={boxes} onChange={(e) => setBoxes(e.target.checked)} /> Show boxes</label>
          <span className={`ml-auto ${status === 'error' ? 'text-rose' : 'text-paper/45'}`} aria-live="polite">{status === 'saved' ? 'All changes saved' : status === 'saving' ? 'Saving…' : status === 'unsaved' ? 'Unsaved changes' : 'Not saved'}</span>
          {status === 'error' && <button type="button" onClick={save} className={buttonCls('secondary', '!py-1.5 text-[13px]')}>Try again</button>}
          <button type="button" onClick={undo} disabled={!history.current.length} className={buttonCls('secondary', '!py-1.5 text-[13px]')}>Undo</button>
          <button type="button" onClick={preview} className={buttonCls('secondary', '!py-1.5 text-[13px]')}>Preview PDF</button>
        </div>
        {msg && <p role="alert" className="mb-3 rounded-lg border border-rose/30 bg-rose/10 px-3 py-2 text-[13px] text-rose">{msg}</p>}
        <div ref={stage} tabIndex={0} aria-label="Certificate canvas" className="relative w-full select-none overflow-hidden rounded-lg bg-white outline-none ring-1 ring-white/10 focus-visible:ring-2 focus-visible:ring-emerald" style={{ aspectRatio: `${pic.w} / ${pic.h}`, touchAction: 'none' }} onPointerDown={() => setSel(null)}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`/api/cert/template/${id}/image?v=${pic.v}`} alt="Certificate picture" draggable={false} className="pointer-events-none absolute inset-0 size-full" />
          {size.h > 0 && fields.map((f) => {
            const on = f.id === sel, bw = f.w * size.w;
            let inner: React.ReactNode = null;
            if (f.type === 'text') {
              const t = f.upper ? fill(f.text, values).toUpperCase() : fill(f.text, values);
              const l = layoutText(t, f, bw, f.size * size.h, measure(f.font));
              inner = <div style={{ fontFamily: `"cert-${f.font}"`, fontSize: l.size, lineHeight: 1.25, color: f.color, textAlign: f.align, width: '100%', whiteSpace: 'nowrap' }}>{l.lines.map((line, i) => <div key={i}>{line}</div>)}</div>;
            } else if (f.type === 'qr') inner = qr ? <img src={qr} alt="" draggable={false} className="mx-auto h-full max-w-full object-contain" /> : null;   // eslint-disable-line @next/next/no-img-element
            else inner = f.hasImage ? <img src={`/api/cert/template/${id}/image?field=${f.id}&v=${imgV}`} alt="" draggable={false} className="size-full object-contain" />   // eslint-disable-line @next/next/no-img-element
              : <span className="mx-auto text-center text-[11px] text-slate-500">Signature / logo<br />select, then upload</span>;
            return (
              <div key={f.id} onPointerDown={(e) => drag(e, f, 'move')} className={`absolute flex items-center ${canEdit ? 'cursor-move' : ''}`}
                style={{ left: `${f.x * 100}%`, top: `${f.y * 100}%`, width: `${f.w * 100}%`, height: `${f.h * 100}%`, outline: on ? '2px solid #2aa8e0' : boxes ? '1px dashed rgba(42,168,224,.7)' : 'none', background: on ? 'rgba(42,168,224,.08)' : 'transparent' }}>
                {inner}
                {on && canEdit && <span onPointerDown={(e) => drag(e, f, 'size')} aria-label="Resize" className="absolute -bottom-2 -right-2 size-4 cursor-nwse-resize rounded-sm border-2 border-white bg-[#2aa8e0]" />}
              </div>
            );
          })}
        </div>
        <p className="mt-2 text-[12.5px] text-paper/45">Drag a box to move it, drag its blue corner to resize. Arrow keys nudge (Shift = bigger steps), Delete removes, Ctrl+Z undoes. A name that is too long for its box is made smaller automatically.</p>
      </div>

      <div className="space-y-4">
        {canEdit && (
          <div className="rounded-xl border border-white/[0.08] p-4">
            <p className="mb-2.5 text-[13.5px] font-semibold">Add a field</p>
            <div className="flex flex-wrap gap-1.5">{PRESETS.map(([label, make]) => <button key={label} type="button" onClick={() => { const f = make(); change([...fields, f]); setSel(f.id); }} className="rounded-md border border-white/12 px-2 py-1 text-[12.5px] hover:bg-white/[0.07]">+ {label}</button>)}</div>
            {!fields.length && <p className="mt-2.5 text-[12.5px] text-paper/50">Start with <b>+ Name</b>.</p>}
          </div>
        )}
        {current && canEdit && (
          <div className="space-y-3 rounded-xl border border-emerald/40 p-4">
            <div className="flex items-center justify-between"><p className="text-[13.5px] font-semibold">{current.type === 'qr' ? 'QR code' : current.type === 'image' ? 'Signature / logo' : 'Text'}</p>
              <button type="button" onClick={() => { change(fields.filter((f) => f.id !== current.id)); setSel(null); }} className="text-[12.5px] text-rose hover:underline">Remove</button></div>
            {current.type === 'text' && (<>
              <label className="block text-[12.5px] text-paper/65">Text<textarea rows={2} value={current.text} maxLength={400} onChange={(e) => patch(current.id, { text: e.target.value })} className={`${inputCls} mt-1`} /></label>
              <div className="flex flex-wrap gap-1">{PLACEHOLDERS.map(([k, label]) => <button key={k} type="button" title={label} onClick={() => patch(current.id, { text: `${current.text}{${k}}` })} className="rounded border border-white/10 px-1.5 py-0.5 font-mono text-[11px] text-paper/70 hover:bg-white/[0.07]">{`{${k}}`}</button>)}</div>
              <label className="block text-[12.5px] text-paper/65">Font<select value={current.font} onChange={(e) => { void loadFont(e.target.value).then(() => tick((n) => n + 1)); patch(current.id, { font: e.target.value }); }} className={`${inputCls} mt-1`}>
                {(['script', 'serif', 'sans'] as const).map((g) => <optgroup key={g} label={g === 'script' ? 'Handwriting' : g === 'serif' ? 'Serif' : 'Sans-serif'}>{FONTS.filter((f) => f[2] === g).map((f) => <option key={f[0]} value={f[0]}>{f[1]}</option>)}</optgroup>)}</select></label>
              <label className="block text-[12.5px] text-paper/65">Size<input type="range" min={0.01} max={0.2} step={0.001} value={current.size} onChange={(e) => patch(current.id, { size: Number(e.target.value) }, false)} onPointerDown={() => history.current.push(latest.current)} className="mt-1 w-full" /></label>
              <div className="flex items-center gap-3">
                <label className="flex items-center gap-2 text-[12.5px] text-paper/65">Colour<input type="color" value={current.color} onChange={(e) => patch(current.id, { color: e.target.value }, false)} className="h-8 w-10 rounded border border-white/15 bg-transparent" /></label>
                <div className="ml-auto flex overflow-hidden rounded-md border border-white/12">{(['left', 'center', 'right'] as const).map((a) => <button key={a} type="button" aria-pressed={current.align === a} onClick={() => patch(current.id, { align: a })} className={`px-2.5 py-1 text-[12px] capitalize ${current.align === a ? 'bg-emerald/25 font-semibold' : 'hover:bg-white/[0.06]'}`}>{a}</button>)}</div>
              </div>
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-[12.5px]">
                <label className="flex items-center gap-1.5"><input type="checkbox" checked={current.upper} onChange={(e) => patch(current.id, { upper: e.target.checked })} /> CAPITALS</label>
                <label className="flex items-center gap-1.5"><input type="checkbox" checked={current.wrap} onChange={(e) => patch(current.id, { wrap: e.target.checked })} /> Several lines (for sentences)</label>
              </div>
            </>)}
            {current.type === 'image' && (<>
              <label className={buttonCls('secondary', 'cursor-pointer !py-1.5 text-[13px]')}>{busy ? 'Uploading…' : current.hasImage ? 'Replace image' : 'Upload image'}<input type="file" accept="image/png,image/jpeg" className="sr-only" disabled={busy} onChange={(e) => { if (e.target.files?.[0]) void upload(e.target.files[0], current.id); e.target.value = ''; }} /></label>
              <p className="text-[12.5px] text-paper/50">A PNG with a transparent background looks best for signatures, stamps and logos.</p>
            </>)}
            {current.type === 'qr' && <p className="text-[12.5px] text-paper/55">On each certificate this becomes a QR code that opens its own verification page. Keep it at least 2 cm wide when printed.</p>}
          </div>
        )}
        <div className="rounded-xl border border-white/[0.08] p-4">
          <p className="text-[13.5px] font-semibold">Picture</p>
          <p className="mt-1 text-[12.5px] text-paper/55">{pic.w} × {pic.h} px</p>
          {canEdit && <label className={buttonCls('secondary', 'mt-2.5 cursor-pointer !py-1.5 text-[13px]')}>{busy ? 'Uploading…' : 'Replace picture'}<input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" disabled={busy} onChange={(e) => { if (e.target.files?.[0]) void upload(e.target.files[0]); e.target.value = ''; }} /></label>}
          <p className="mt-2.5 text-[12px] text-paper/40">Fields stay where they are. Certificates already issued keep their stored PDF.</p>
        </div>
      </div>
    </div>
  );
}
