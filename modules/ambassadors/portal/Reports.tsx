// FILE: modules/ambassadors/portal/Reports.tsx — periodic reports that go up the reporting line
import Link from 'next/link';
import { Badge, Card, EmptyState, Field, PageHeader, fmtDate, inputCls } from '@/components/admin/ui';
import { Notice } from '@/components/admin/kit';
import ActionForm, { FieldError, SubmitButton } from '@/components/admin/ActionForm';
import { isId } from '@/lib/admin/result';
import { requireMe } from '../access';
import { Report } from '../models';
import { getSettings, managerOf } from '../service';
import { submitReport } from '../actions/portal';
import { Feedback, ReviewBadge } from '../components/ui';

export const metadata = { title: 'Reports' };

export default async function Reports({ searchParams }: { searchParams: Promise<{ edit?: string }> }) {
  const me = await requireMe();
  const { edit } = await searchParams;
  const [rows, boss, settings] = await Promise.all([Report.find({ member: me.member._id }).sort({ createdAt: -1 }).limit(100).populate<{ to: { name: string } | null }>('to', 'name').lean(), managerOf(me.member), getSettings()]);
  const e = isId(edit) ? rows.find((r) => String(r._id) === edit && r.status === 'changes') : undefined;
  const month = new Date().toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'Asia/Karachi' });
  return (
    <>
      <PageHeader eyebrow="Me" title="Reports" description={`A short, honest account of the period: what happened, what got in the way, what comes next. Due: ${settings.reportDay}.`} />
      <Notice>{boss ? <>Your report goes to <b>{boss.name}</b> ({boss.role}). They can reply, send it back or forward it upward. The programme team can read every report.</> : <>There is no lead above you in the structure yet, so your report goes straight to the programme team.</>}</Notice>
      <div className="grid gap-5 lg:grid-cols-5">
        <Card title={e ? 'Fix and send again' : 'New report'} className="lg:col-span-3 lg:self-start">
          {e && <div className="mb-4"><Feedback text={e.feedback} by={e.reviewedBy} at={e.reviewedAt} /></div>}
          <ActionForm key={e ? String(e._id) : 'new'} action={submitReport} resetOnSuccess={!e} className="space-y-4">
            {e && <input type="hidden" name="id" value={String(e._id)} />}
            <div className="grid grid-cols-2 gap-3">
              <Field label="Kind"><select name="period" defaultValue={e?.period ?? 'monthly'} className={inputCls}><option value="weekly">Weekly</option><option value="monthly">Monthly</option><option value="event">After an event</option><option value="other">Other</option></select></Field>
              <Field label="Covers"><input name="label" required maxLength={80} defaultValue={e?.label ?? month} className={inputCls} /><FieldError name="label" /></Field>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <Field label="Events held"><input name="events" type="number" min={0} defaultValue={e?.metrics.events ?? 0} className={inputCls} /></Field>
              <Field label="People reached"><input name="reached" type="number" min={0} defaultValue={e?.metrics.reached ?? 0} className={inputCls} /></Field>
              <Field label="New members"><input name="recruited" type="number" min={0} defaultValue={e?.metrics.recruited ?? 0} className={inputCls} /></Field>
            </div>
            <Field label="Summary"><textarea name="summary" rows={4} required maxLength={4000} defaultValue={e?.summary} placeholder="What happened in this period?" className={inputCls} /><FieldError name="summary" /></Field>
            <Field label="Highlights (optional)"><textarea name="highlights" rows={2} maxLength={3000} defaultValue={e?.highlights} placeholder="What went well, who deserves credit." className={inputCls} /></Field>
            <Field label="Challenges (optional)"><textarea name="challenges" rows={2} maxLength={3000} defaultValue={e?.challenges} placeholder="What blocked you. What help you need." className={inputCls} /></Field>
            <Field label="Next steps (optional)"><textarea name="next" rows={2} maxLength={3000} defaultValue={e?.next} className={inputCls} /></Field>
            <div className="flex items-center gap-3"><SubmitButton pendingText="Sending…">{e ? 'Send again' : 'Send report'}</SubmitButton>{e && <Link href="/portal/reports" className="text-[13px] text-paper/55 hover:text-paper">Cancel</Link>}</div>
          </ActionForm>
        </Card>
        <div className="space-y-3 lg:col-span-2">
          {rows.length ? rows.map((r) => (
            <Card key={String(r._id)}>
              <div className="flex flex-wrap items-start justify-between gap-2"><div><p className="text-[14.5px] font-semibold">{r.label}</p><p className="text-[12.5px] text-paper/50">{r.period} · sent {fmtDate(r.createdAt)} to {r.to?.name ?? 'the programme team'}</p></div><span className="flex gap-1.5">{r.escalated && <Badge tone="amber">Forwarded up</Badge>}<ReviewBadge status={r.status} /></span></div>
              <p className="mt-2 line-clamp-3 whitespace-pre-line text-[13.5px] text-paper/70">{r.summary}</p>
              <Feedback text={r.feedback} by={r.reviewedBy} at={r.reviewedAt} />
              {r.status === 'changes' && <Link href={`/portal/reports?edit=${r._id}`} className="mt-3 inline-block text-[13px] font-semibold text-emerald-soft hover:underline">Fix and send again →</Link>}
            </Card>)) : <Card><EmptyState title="No reports yet" body="Your first report can be short. What matters is that it is true." /></Card>}
        </div>
      </div>
    </>
  );
}
