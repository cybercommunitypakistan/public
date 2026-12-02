// FILE: modules/ambassadors/portal/Activities.tsx — log what I did; it counts once it is verified
import Link from 'next/link';
import { Card, EmptyState, Field, PageHeader, fmtDate, inputCls } from '@/components/admin/ui';
import { Stat } from '@/components/admin/kit';
import ActionForm, { FieldError, SubmitButton } from '@/components/admin/ActionForm';
import { isId } from '@/lib/admin/result';
import { ACTIVITY_TYPES } from '../config';
import { requireMe } from '../access';
import { Activity } from '../models';
import { logActivity } from '../actions/portal';
import { EvidenceView, Feedback, ReviewBadge, dateInput } from '../components/ui';
import { EvidenceInput } from '../components/Uploads';

export const metadata = { title: 'Activities' };

export default async function Activities({ searchParams }: { searchParams: Promise<{ edit?: string }> }) {
  const me = await requireMe();
  const { edit } = await searchParams;
  const rows = await Activity.find({ member: me.member._id }).sort({ date: -1 }).limit(200).lean();
  const editing = isId(edit) ? rows.find((r) => String(r._id) === edit && r.status === 'changes') : undefined;
  const ok = rows.filter((r) => r.status === 'approved');
  return (
    <>
      <PageHeader eyebrow="Me" title="Activities" description="Sessions you ran, campuses you visited, people you brought in, content you made. Log each one with proof; once your lead verifies it, it counts toward your record and earns points." />
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Verified" value={ok.length} /><Stat label="People reached" value={ok.reduce((a, r) => a + r.reach, 0)} hint="verified activities only" />
        <Stat label="Waiting for verification" value={rows.filter((r) => r.status === 'pending').length} /><Stat label="Points from activities" value={ok.reduce((a, r) => a + r.points, 0)} />
      </div>
      <div className="grid gap-5 lg:grid-cols-5">
        <Card title={editing ? 'Fix and send again' : 'Log an activity'} className="lg:col-span-2 lg:self-start">
          {editing && <div className="mb-4"><Feedback text={editing.feedback} by={editing.reviewedBy} at={editing.reviewedAt} /></div>}
          <ActionForm key={editing ? String(editing._id) : 'new'} action={logActivity} resetOnSuccess={!editing} className="space-y-4">
            {editing && <input type="hidden" name="id" value={String(editing._id)} />}
            <Field label="Title"><input name="title" required maxLength={160} defaultValue={editing?.title} placeholder="e.g. Phishing awareness session at the CS department" className={inputCls} /><FieldError name="title" /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Type"><select name="type" required defaultValue={editing?.type ?? ''} className={inputCls}><option value="">Choose…</option>{ACTIVITY_TYPES.map((t) => <option key={t}>{t}</option>)}</select><FieldError name="type" /></Field>
              <Field label="Date"><input name="date" type="date" required defaultValue={dateInput(editing?.date ?? new Date())} className={inputCls} /><FieldError name="date" /></Field>
            </div>
            <Field label="People reached" hint="Attendees, sign-ups… 0 if it does not apply."><input name="reach" type="number" min={0} max={1000000} defaultValue={editing?.reach ?? 0} className={inputCls} /></Field>
            <Field label="What happened?"><textarea name="note" rows={4} required maxLength={3000} defaultValue={editing?.note} placeholder="What you did, your own part in it, and the outcome." className={inputCls} /><FieldError name="note" /></Field>
            <EvidenceInput links={editing?.links.join('\n')} files={editing?.files} required /><FieldError name="links" />
            <div className="flex items-center gap-3"><SubmitButton pendingText="Sending…">{editing ? 'Send again' : 'Send for verification'}</SubmitButton>{editing && <Link href="/portal/activities" className="text-[13px] text-paper/55 hover:text-paper">Cancel</Link>}</div>
          </ActionForm>
        </Card>
        <div className="space-y-3 lg:col-span-3">
          {rows.length ? rows.map((a) => (
            <Card key={String(a._id)}>
              <div className="flex flex-wrap items-start justify-between gap-2"><div className="min-w-0"><p className="text-[14.5px] font-semibold">{a.title}</p><p className="text-[12.5px] text-paper/50">{a.type} · {fmtDate(a.date)}{a.reach ? ` · ${a.reach} reached` : ''}{a.points ? ` · +${a.points} points` : ''}</p></div><ReviewBadge status={a.status} /></div>
              <div className="mt-2"><EvidenceView note={a.note} links={a.links} files={a.files} /></div>
              <Feedback text={a.feedback} by={a.reviewedBy} at={a.reviewedAt} />
              {a.status === 'changes' && <Link href={`/portal/activities?edit=${a._id}`} className="mt-3 inline-block text-[13px] font-semibold text-emerald-soft hover:underline">Fix and send again →</Link>}
            </Card>)) : <Card><EmptyState title="Nothing logged yet" body="Your first activity is the hardest. Even a small one counts: a class announcement, a post, helping at an event." /></Card>}
        </div>
      </div>
    </>
  );
}
