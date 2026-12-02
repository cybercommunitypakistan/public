// =============================================================================
// FILE: components/admin/Bulk.tsx — bulk actions + CSV import for any list
//
// <BulkForm action={serverAction} actions={[['approve','Approve'],…]}>
//    …table whose rows contain <RowCheck id="…" />…
// </BulkForm>
// The server action receives FormData with `ids` (repeated) and `bulk` (the chosen action).
//
// <CsvImport action={serverAction} columns={[…]} sample="…" />
// Reads the file in the browser, shows a preview, then sends the text as `csv`.
// =============================================================================
'use client';

import { useActionState, useEffect, useRef, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { parseCsv } from '@/lib/csv';
import type { ActionState } from './ActionForm';
import { buttonCls, inputCls } from './ui';

type Action = (prev: ActionState, fd: FormData) => Promise<ActionState>;

export function Banner({ state }: { state: ActionState }) {
  if (!state || !(state.message || state.error)) return null;
  return (
    <div role={state.ok ? 'status' : 'alert'} className={`mb-4 whitespace-pre-line rounded-lg border px-4 py-3 text-[13.5px] ${state.ok ? 'border-emerald/30 bg-emerald/10 text-emerald-soft' : 'border-rose/30 bg-rose/10 text-rose'}`}>
      {state.ok ? state.message : state.error}
    </div>
  );
}

export function BulkForm({ action, actions, children, extra }: { action: Action; actions: [string, string, string?][]; children: ReactNode; extra?: ReactNode }) {
  const [state, formAction, pending] = useActionState<ActionState, FormData>(action, null);
  const ref = useRef<HTMLFormElement>(null);
  const [n, setN] = useState(0);
  const router = useRouter();
  const boxes = () => Array.from(ref.current?.querySelectorAll<HTMLInputElement>('input[name="ids"]') ?? []);
  const recount = () => setN(boxes().filter((b) => b.checked).length);
  useEffect(() => { if (state?.ok) { boxes().forEach((b) => (b.checked = false)); setN(0); router.refresh(); } /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [state]);
  return (
    <form ref={ref} action={formAction} onChange={recount}
      onSubmit={(e) => {
        const chosen = new FormData(e.currentTarget).get('bulk');
        const meta = actions.find((a) => a[0] === chosen);
        if (!chosen || !n) { e.preventDefault(); return; }
        if (meta?.[2] && !window.confirm(meta[2].replace('{n}', String(n)))) e.preventDefault();
      }}>
      <Banner state={state} />
      <div className="flex flex-wrap items-center gap-2 border-b border-white/[0.07] px-4 py-2.5">
        <label className="flex items-center gap-2 text-[13px] text-paper/70">
          <input type="checkbox" aria-label="Select all on this page" onChange={(e) => { boxes().forEach((b) => (b.checked = e.target.checked)); recount(); }} />
          {n ? `${n} selected` : 'Select all'}
        </label>
        <select name="bulk" defaultValue="" aria-label="Bulk action" className={`${inputCls} !w-auto !py-1.5 text-[13px]`}>
          <option value="">With selected…</option>
          {actions.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
        {extra}
        <button disabled={pending || !n} className={buttonCls('secondary', '!py-1.5 text-[13px]')}>{pending ? 'Working…' : 'Apply'}</button>
      </div>
      {children}
    </form>
  );
}
export const RowCheck = ({ id, label }: { id: string; label?: string }) => <input type="checkbox" name="ids" value={id} aria-label={label ? `Select ${label}` : 'Select row'} />;

export function CsvImport({ action, columns, sampleHref, hint, extra, buttonLabel = 'Import' }: {
  action: Action; columns: string[]; sampleHref?: string; hint?: string; extra?: ReactNode; buttonLabel?: string;
}) {
  const [state, formAction, pending] = useActionState<ActionState, FormData>(action, null);
  const [text, setText] = useState('');
  const [err, setErr] = useState('');
  const router = useRouter();
  const parsed = text ? parseCsv(text) : null;
  useEffect(() => { if (state?.ok) { setText(''); router.refresh(); } }, [state, router]);
  return (
    <form action={formAction}>
      <Banner state={state} />
      <input type="hidden" name="csv" value={text} />
      <p className="text-[13px] text-paper/60">
        Columns: {columns.map((c, i) => <span key={c}>{i ? ', ' : ''}<code className="rounded bg-white/[0.07] px-1 text-[12px]">{c}</code></span>)}. Extra columns are ignored.{hint ? ` ${hint}` : ''}
        {sampleHref && <> <a href={sampleHref} className="text-emerald-soft underline">Download a sample file</a>.</>}
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <input type="file" accept=".csv,text/csv,.tsv,.txt" aria-label="CSV file" className="max-w-full text-[13px] file:mr-3 file:rounded-lg file:border-0 file:bg-white/10 file:px-3 file:py-2 file:text-[13px] file:font-semibold file:text-paper"
          onChange={async (e) => {
            const f = e.target.files?.[0]; setErr('');
            if (!f) return setText('');
            if (f.size > 900_000) { setErr('That file is larger than 900 KB. Split it into smaller files.'); e.target.value = ''; return; }
            setText(await f.text());
          }} />
        {extra}
        <button disabled={pending || !parsed?.rows.length} className={buttonCls('primary')}>{pending ? 'Importing…' : parsed?.rows.length ? `${buttonLabel} ${parsed.rows.length} row${parsed.rows.length === 1 ? '' : 's'}` : buttonLabel}</button>
      </div>
      {err && <p className="mt-2 text-[13px] text-rose">{err}</p>}
      {parsed && parsed.rows.length > 0 && (
        <div className="mt-3 overflow-x-auto rounded-lg border border-white/[0.08]">
          <table className="w-full text-left text-[12.5px]">
            <thead><tr className="border-b border-white/[0.07]">{parsed.headers.slice(0, 8).map((h) => <th key={h} className="max-w-[180px] truncate px-3 py-2 font-semibold text-paper/60">{h}</th>)}</tr></thead>
            <tbody>{parsed.rows.slice(0, 4).map((r, i) => <tr key={i} className="border-b border-white/[0.04]">{parsed.headers.slice(0, 8).map((h) => <td key={h} className="max-w-[180px] truncate px-3 py-1.5 text-paper/75">{r[h]}</td>)}</tr>)}</tbody>
          </table>
          <p className="px-3 py-2 text-[12px] text-paper/45">Preview of the first {Math.min(4, parsed.rows.length)} of {parsed.rows.length} row(s){parsed.headers.length > 8 ? `, first 8 of ${parsed.headers.length} columns` : ''}.{parsed.truncated ? ' The file is longer than the limit; the rest is ignored.' : ''}</p>
        </div>
      )}
    </form>
  );
}
