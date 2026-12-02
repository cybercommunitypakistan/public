// FILE: modules/ambassadors/portal/Proposals.tsx — propose an event, campaign or partnership and follow the decision
import Link from 'next/link';
import { Card, EmptyState, Field, PageHeader, fmtDate, inputCls } from '@/components/admin/ui';
import ActionForm, { FieldError, SubmitButton } from '@/components/admin/ActionForm';
import { isId } from '@/lib/admin/result';
import { PROPOSAL_TYPES } from '../config';
import { requireMe } from '../access';
import { Proposal } from '../models';
import { submitProposal } from '../actions/portal';
import { Feedback, ReviewBadge } from '../components/ui';

export const metadata = { title: 'Proposals' };

export default async function Proposals({ searchParams }: { searchParams: Promise<{ edit?: string }> }) {
  const me = await requireMe();
  const { edit } = await searchParams;
  const rows = await Proposal.find({ member: me.member._id }).sort({ createdAt: -1 }).limit(100).lean();
  const e = isId(edit) ? rows.find((r) => String(r._id) === edit && r.status === 'changes') : undefined;
  return (
    <>
      <PageHeader eyebrow="Me" title="Proposals" description="Have an idea for an event, a workshop, a campaign or a partner on your campus? Propose it here. Nothing should be announced in CCP’s name before it is approved." />
      <div className="grid gap-5 lg:grid-cols-5">
        <Card title={e ? 'Fix and send again' : 'New proposal'} className="lg:col-span-3 lg:self-start">
          {e && <div className="mb-4"><Feedback text={e.feedback} by={e.reviewedBy} at={e.reviewedAt} /></div>}
          <ActionForm key={e ? String(e._id) : 'new'} action={submitProposal} resetOnSuccess={!e} className="space-y-4">
            {e && <input type="hidden" name="id" value={String(e._id)} />}
            <Field label="Title"><input name="title" required maxLength={160} defaultValue={e?.title} className={inputCls} /><FieldError name="title" /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Kind"><select name="kind" required defaultValue={e?.kind ?? ''} className={inputCls}><option value="">Choose…</option>{PROPOSAL_TYPES.map((t) => <option key={t}>{t}</option>)}</select><FieldError name="kind" /></Field>
              <Field label="When (optional)"><input name="proposedDate" maxLength={60} defaultValue={e?.proposedDate} placeholder="e.g. second week of December" className={inputCls} /></Field>
            </div>
            <Field label="The idea"><textarea name="description" rows={5} required maxLength={5000} defaultValue={e?.description} placeholder="What, for whom, where and how." className={inputCls} /><FieldError name="description" /></Field>
            <Field label="What it should achieve (optional)"><textarea name="objectives" rows={2} maxLength={2000} defaultValue={e?.objectives} className={inputCls} /></Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Budget (optional)"><input name="budget" maxLength={200} defaultValue={e?.budget} placeholder="e.g. none / PKR 15,000 for printing" className={inputCls} /></Field>
              <Field label="What you need from CCP (optional)"><input name="needs" maxLength={2000} defaultValue={e?.needs} placeholder="Speaker, letter, design, certificates…" className={inputCls} /></Field>
            </div>
            <div className="flex items-center gap-3"><SubmitButton pendingText="Sending…">{e ? 'Send again' : 'Submit proposal'}</SubmitButton>{e && <Link href="/portal/proposals" className="text-[13px] text-paper/55 hover:text-paper">Cancel</Link>}</div>
          </ActionForm>
        </Card>
        <div className="space-y-3 lg:col-span-2">
          {rows.length ? rows.map((p) => (
            <Card key={String(p._id)}>
              <div className="flex flex-wrap items-start justify-between gap-2"><div><p className="text-[14.5px] font-semibold">{p.title}</p><p className="text-[12.5px] text-paper/50">{p.kind} · {fmtDate(p.createdAt)}</p></div><ReviewBadge status={p.status} /></div>
              <p className="mt-2 line-clamp-3 whitespace-pre-line text-[13.5px] text-paper/70">{p.description}</p>
              <Feedback text={p.feedback} by={p.reviewedBy} at={p.reviewedAt} />
              {p.status === 'changes' && <Link href={`/portal/proposals?edit=${p._id}`} className="mt-3 inline-block text-[13px] font-semibold text-emerald-soft hover:underline">Fix and send again →</Link>}
            </Card>)) : <Card><EmptyState title="No proposals yet" /></Card>}
        </div>
      </div>
    </>
  );
}
