// =============================================================================
// FILE: modules/certificates/components/IssueTools.tsx — issue one certificate, or a whole sheet
// Bulk: the sheet is read and checked in the browser first (missing names, bad
// emails, repeated people), then sent in small groups so progress is visible,
// one bad row never stops the rest, and it can be stopped at any time.
// =============================================================================
'use client';

import { useMemo, useRef, useState } from 'react';
import { parseCsv, pick, toCsv } from '@/lib/csv';
import ActionForm, { FieldError, SubmitButton } from '@/components/admin/ActionForm';
import { buttonCls, inputCls } from '@/components/admin/ui';
import { issueBatch, issueOne, newBatchId, type BatchRowResult } from '../actions';

type Tpl = { id: string; name: string; title: string; keys: string[] };
type Row = { name: string; email: string; event: string; date: string; title: string; designation: string; ambassadorId: string };
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const lbl = 'mb-1.5 block text-[12.5px] font-medium text-paper/70';

export default function IssueTools({ templates, mail, preset }: { templates: Tpl[]; mail: boolean; preset?: string }) {
  const [mode, setMode] = useState<'one' | 'many'>('one');
  const [tplId, setTplId] = useState(preset && templates.some((t) => t.id === preset) ? preset : templates[0]?.id ?? '');
  const tpl = templates.find((t) => t.id === tplId);
  const uses = (k: string) => !tpl || tpl.keys.includes(k);

  // ---- bulk state
  const [rows, setRows] = useState<Row[]>([]);
  const [fileErr, setFileErr] = useState('');
  const [event, setEvent] = useState(''); const [date, setDate] = useState('');
  const [sendEmail, setSendEmail] = useState(mail); const [allowDup, setAllowDup] = useState(false);
  const [results, setResults] = useState<(BatchRowResult | null)[]>([]);
  const [running, setRunning] = useState(false); const [fatal, setFatal] = useState(''); const [batch, setBatch] = useState('');
  const stop = useRef(false);

  const check = useMemo(() => {
    const seen = new Set<string>(); let noName = 0, badEmail = 0, noEmail = 0, repeats = 0;
    for (const r of rows) {
      if (r.name.trim().length < 2) noName++;
      if (!r.email) noEmail++; else if (!EMAIL.test(r.email)) badEmail++;
      const k = `${(r.email || r.name).toLowerCase()}|${(r.event || event).toLowerCase()}`; if (seen.has(k)) repeats++; seen.add(k);
    }
    return { noName, badEmail, noEmail, repeats, good: rows.length - noName - badEmail };
  }, [rows, event]);

  async function readFile(f: File) {
    setFileErr(''); setResults([]); setFatal(''); setBatch('');
    if (f.size > 900_000) return setFileErr('That file is larger than 900 KB. Split it into smaller files.');
    const parsed = parseCsv(await f.text(), 2000);
    if (!parsed.rows.length) return setFileErr('No rows found. The first line must be the column titles, e.g. name,email,event,date');
    if (!parsed.headers.some((h) => /name/i.test(h))) return setFileErr(`No “name” column found. Columns in this file: ${parsed.headers.join(', ')}`);
    setRows(parsed.rows.map((r) => ({ name: pick(r, ['name', 'full name', 'participant', 'recipient']), email: pick(r, ['email', 'email address', 'e-mail']).toLowerCase(), event: pick(r, ['event', 'programme', 'program', 'course']), date: pick(r, ['date', 'event date']),
      title: pick(r, ['title', 'certificate title']), designation: pick(r, ['designation', 'role', 'position']), ambassadorId: pick(r, ['ambassador id', 'ambassador_id', 'member id']) })));
    if (parsed.truncated) setFileErr('Only the first 2000 rows were read. Issue the rest from a second file.');
  }
  async function run() {
    if (!tpl) return;
    stop.current = false; setRunning(true); setFatal('');
    const id = batch || (await newBatchId()); setBatch(id);
    const out = results.length === rows.length ? [...results] : rows.map(() => null);
    for (let i = 0; i < rows.length && !stop.current; i += 5) {
      const idx = [...Array(Math.min(5, rows.length - i)).keys()].map((k) => i + k).filter((k) => !out[k]?.ok);   // never issue a row twice
      if (!idx.length) continue;
      const send = idx.map((k) => ({ ...rows[k], event: rows[k].event || event, date: rows[k].date || date }));
      const r = await issueBatch(tpl.id, id, send, { sendEmail, allowDuplicate: allowDup }).catch(() => null);
      if (!r) { setFatal('Connection lost. Nothing was issued twice — press “Continue” to carry on from where it stopped.'); break; }
      if (!r.ok) { setFatal(r.error); break; }
      idx.forEach((k, n) => { out[k] = r.results[n]; });
      setResults([...out]);
    }
    setRunning(false);
  }
  const done = results.filter(Boolean).length, okCount = results.filter((r) => r?.ok).length, failed = results.filter((r) => r && !r.ok).length;
  const download = () => {
    const csv = toCsv(['name', 'email', 'event', 'result', 'certificate_id', 'verify_link', 'note'], rows.map((r, i) => [r.name, r.email, r.event || event, results[i] ? (results[i]!.ok ? 'issued' : 'failed') : 'not processed', results[i]?.certId ?? '', results[i]?.certId ? `${location.origin}/verify/${results[i]!.certId}` : '', results[i]?.error ?? results[i]?.warnings?.join(' ') ?? '']));
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); a.download = 'certificate-results.csv'; a.click(); URL.revokeObjectURL(a.href);
  };

  if (!templates.length) return <p className="text-[14px] text-paper/60">There is no active template with a picture and fields yet. Create one under Templates first.</p>;
  const picker = (
    <label className="block"><span className={lbl}>Template</span>
      <select name="template" value={tplId} onChange={(e) => setTplId(e.target.value)} disabled={running} className={inputCls}>{templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
  );
  return (
    <div>
      <div className="mb-5 inline-flex overflow-hidden rounded-lg border border-white/12" role="tablist">
        {([['one', 'One certificate'], ['many', 'Many (from a sheet)']] as const).map(([m, l]) => <button key={m} type="button" role="tab" aria-selected={mode === m} disabled={running} onClick={() => setMode(m)} className={`px-4 py-2 text-[13.5px] ${mode === m ? 'bg-emerald/20 font-semibold' : 'text-paper/65 hover:bg-white/[0.05]'}`}>{l}</button>)}
      </div>

      {mode === 'one' ? (
        <ActionForm action={issueOne} className="max-w-2xl space-y-4">
          {picker}<FieldError name="template" />
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block"><span className={lbl}>Name on the certificate</span><input name="name" required maxLength={120} autoComplete="off" className={inputCls} /></label>
            <label className="block"><span className={lbl}>Email {mail ? '' : '(optional)'}</span><input name="email" type="email" maxLength={254} autoComplete="off" className={inputCls} /></label>
            {uses('event') && <label className="block"><span className={lbl}>Event / programme</span><input name="event" maxLength={160} className={inputCls} /></label>}
            {uses('date') && <label className="block"><span className={lbl}>Event date (as it should be printed)</span><input name="date" maxLength={60} placeholder="1 November 2026" className={inputCls} /></label>}
            {uses('designation') && <label className="block"><span className={lbl}>Designation</span><input name="designation" maxLength={120} className={inputCls} /></label>}
            {uses('ambassador_id') && <label className="block"><span className={lbl}>Ambassador ID</span><input name="ambassadorId" maxLength={40} className={inputCls} /></label>}
            <label className="block"><span className={lbl}>Title (optional)</span><input name="title" maxLength={120} placeholder={tpl?.title} className={inputCls} /></label>
          </div>
          <div className="space-y-1.5 text-[13.5px]">
            <label className="flex items-center gap-2"><input type="checkbox" name="sendEmail" defaultChecked={mail} disabled={!mail} /> Email the certificate to them{!mail && <span className="text-paper/45"> — email is not set up</span>}</label>
            <label className="flex items-center gap-2"><input type="checkbox" name="allowDuplicate" /> Issue even if this person already has this certificate for the same event</label>
          </div>
          <SubmitButton pendingText="Issuing…">Issue certificate</SubmitButton>
        </ActionForm>
      ) : (
        <div className="space-y-5">
          <div className="grid max-w-3xl gap-4 sm:grid-cols-3">
            {picker}
            <label className="block"><span className={lbl}>Event (when the sheet has none)</span><input value={event} onChange={(e) => setEvent(e.target.value)} maxLength={160} disabled={running} className={inputCls} /></label>
            <label className="block"><span className={lbl}>Event date (when the sheet has none)</span><input value={date} onChange={(e) => setDate(e.target.value)} maxLength={60} placeholder="1 November 2026" disabled={running} className={inputCls} /></label>
          </div>
          <div>
            <p className="text-[13px] text-paper/60">Sheet columns: <code className="rounded bg-white/[0.07] px-1 text-[12px]">name</code> (required), <code className="rounded bg-white/[0.07] px-1 text-[12px]">email</code>, <code className="rounded bg-white/[0.07] px-1 text-[12px]">event</code>, <code className="rounded bg-white/[0.07] px-1 text-[12px]">date</code>, <code className="rounded bg-white/[0.07] px-1 text-[12px]">designation</code>, <code className="rounded bg-white/[0.07] px-1 text-[12px]">ambassador id</code>. Save your sheet as CSV. Up to 2000 rows.</p>
            <input type="file" accept=".csv,text/csv,.tsv,.txt" aria-label="CSV file" disabled={running} onChange={(e) => e.target.files?.[0] && readFile(e.target.files[0])}
              className="mt-2.5 max-w-full text-[13px] file:mr-3 file:rounded-lg file:border-0 file:bg-white/10 file:px-3 file:py-2 file:text-[13px] file:font-semibold file:text-paper" />
            {fileErr && <p role="alert" className="mt-2 text-[13px] text-rose">{fileErr}</p>}
          </div>
          {rows.length > 0 && (<>
            <div className="rounded-lg border border-white/[0.08] px-4 py-3 text-[13.5px]">
              <p><b>{rows.length}</b> row(s) read · <b className="text-emerald-soft">{check.good}</b> ready to issue</p>
              <ul className="mt-1 space-y-0.5 text-[13px]">
                {check.noName > 0 && <li className="text-rose">{check.noName} without a name — these will fail</li>}
                {check.badEmail > 0 && <li className="text-rose">{check.badEmail} with an email that is not valid — these will fail</li>}
                {check.noEmail > 0 && <li className="text-amber-200">{check.noEmail} without an email — issued, but nothing can be sent to them</li>}
                {check.repeats > 0 && <li className="text-amber-200">{check.repeats} repeated person/event — skipped unless you allow duplicates</li>}
              </ul>
            </div>
            <div className="space-y-1.5 text-[13.5px]">
              <label className="flex items-center gap-2"><input type="checkbox" checked={sendEmail} disabled={!mail || running} onChange={(e) => setSendEmail(e.target.checked)} /> Email each certificate{!mail && <span className="text-paper/45"> — email is not set up; they will still appear in the list and on the verify page</span>}</label>
              <label className="flex items-center gap-2"><input type="checkbox" checked={allowDup} disabled={running} onChange={(e) => setAllowDup(e.target.checked)} /> Allow duplicates</label>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              {!running && done < rows.length && <button type="button" onClick={run} className={buttonCls('primary')}>{done ? `Continue (${rows.length - done} left)` : `Issue ${rows.length} certificate${rows.length === 1 ? '' : 's'}`}</button>}
              {!running && failed > 0 && done === rows.length && <button type="button" onClick={run} className={buttonCls('secondary')}>Try the {failed} failed again</button>}
              {running && <button type="button" onClick={() => { stop.current = true; }} className={buttonCls('danger')}>Stop</button>}
              {done > 0 && <button type="button" onClick={download} className={buttonCls('secondary')}>Download results (CSV)</button>}
              {batch && done > 0 && <a href={`/admin/certificates?batch=${batch}`} className="text-[13px] font-semibold text-emerald-soft hover:underline">See them in the list →</a>}
            </div>
            {(running || done > 0) && (
              <div aria-live="polite">
                <div className="h-2 overflow-hidden rounded-full bg-white/[0.08]"><div className="h-full bg-emerald" style={{ width: `${(done / rows.length) * 100}%` }} /></div>
                <p className="mt-1.5 text-[13px] text-paper/65">{running ? 'Working… keep this page open. ' : done === rows.length ? 'Finished. ' : 'Stopped. '}{done} of {rows.length} processed · {okCount} issued{failed ? <span className="text-rose"> · {failed} failed</span> : null}</p>
              </div>
            )}
            {fatal && <p role="alert" className="rounded-lg border border-rose/30 bg-rose/10 px-4 py-3 text-[13.5px] text-rose">{fatal}</p>}
            <div className="max-h-[420px] overflow-auto rounded-lg border border-white/[0.08]">
              <table className="w-full min-w-[620px] text-left text-[13px]">
                <thead className="sticky top-0 bg-ink-2"><tr className="border-b border-white/[0.07] text-[11.5px] uppercase tracking-wide text-paper/45"><th className="px-3 py-2">#</th><th className="px-3 py-2">Name</th><th className="px-3 py-2">Email</th><th className="px-3 py-2">Event</th><th className="px-3 py-2">Result</th></tr></thead>
                <tbody>{rows.slice(0, 500).map((r, i) => { const x = results[i]; return (
                  <tr key={i} className="border-b border-white/[0.04]"><td className="px-3 py-1.5 text-paper/40">{i + 1}</td><td className="px-3 py-1.5">{r.name || <span className="text-rose">missing</span>}</td>
                    <td className={`px-3 py-1.5 ${r.email && !EMAIL.test(r.email) ? 'text-rose' : 'text-paper/65'}`}>{r.email || '—'}</td><td className="px-3 py-1.5 text-paper/65">{r.event || event || '—'}</td>
                    <td className="px-3 py-1.5">{!x ? <span className="text-paper/35">waiting</span> : x.ok ? <><span className="font-mono text-emerald-soft">{x.certId}</span>{x.warnings?.length ? <span className="block text-[12px] text-amber-200">{x.warnings.join(' ')}</span> : null}</> : <span className="text-rose">{x.error}</span>}</td></tr>); })}</tbody>
              </table>
              {rows.length > 500 && <p className="px-3 py-2 text-[12px] text-paper/45">Showing the first 500 rows. The results file has all of them.</p>}
            </div>
          </>)}
        </div>
      )}
    </div>
  );
}
