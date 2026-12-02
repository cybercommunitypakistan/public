// FILE: modules/ambassadors/admin/ApplicationDetail.tsx — one application: read, score, decide
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { can, requirePermission } from '@/lib/auth/guard';
import { db } from '@/lib/db';
import { Card, Field, PageHeader, fmtDate, inputCls } from '@/components/admin/ui';
import { DefList, Notice } from '@/components/admin/kit';
import ActionForm, { SubmitButton } from '@/components/admin/ActionForm';
import { isId } from '@/lib/admin/result';
import { mailConfigured } from '@/lib/mail';
import { APPLICATION_STATUSES } from '../config';
import { Application, Designation, Member } from '../models';
import { unitOptions } from '../service';
import { approveApplication, reviewApplication } from '../actions/people';
import { SecureHerTag, StatusBadge, UnitSelect } from '../components/ui';

export const metadata = { title: 'Application' };

export default async function ApplicationDetail({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePermission('amb.applications');
  const { id } = await params;
  if (!isId(id)) notFound();
  await db.connect();
  const a = await Application.findById(id).lean();
  if (!a) notFound();
  const [units, desigs, member] = await Promise.all([unitOptions(), Designation.find({ active: true }).sort({ order: 1 }).select('name tier').lean(), a.member ? Member.findById(a.member).select('ambassadorId').lean() : null]);
  const answers: [string, string][] = [
    ['What have you done so far to learn, contribute or help others?', a.contribution], ['Why do you want to become a CCP Ambassador?', a.motivation], ['If selected, how would you contribute in the first 30 days?', a.plan30],
    ['A time you took initiative, helped someone or worked with a team', a.initiative], ['Ambassador or member of another community / company', a.otherCommunities], ['Anything else', a.anythingElse],
  ];
  const linkedin = /^https:\/\//i.test(a.linkedin) ? a.linkedin : '';
  return (
    <>
      <PageHeader eyebrow={<Link href="/admin/ambassadors/applications" className="hover:underline">← Applications</Link>} title={a.name} description={`Applied ${fmtDate(a.submittedAt, true)} · ${a.source === 'import' ? 'imported from a sheet' : a.source === 'public' ? 'website form' : 'added by staff'}`}
        actions={<><StatusBadge list={APPLICATION_STATUSES} value={a.status} />{a.secureHer && <SecureHerTag />}</>} />
      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <Card title="Applicant">
            <DefList items={[['Email', <a key="e" href={`mailto:${a.email}`} className="text-emerald-soft hover:underline">{a.email}</a>], ['WhatsApp', a.phone || '—'], ['City, country', [a.city, a.country].filter(Boolean).join(', ') || '—'],
              ['Status', a.educationStatus || '—'], ['Institution / organisation', a.institution || '—'], ['Field', a.fieldOfStudy || '—'], ['Level', a.level || '—'], ['Primary domain', a.domain || '—'],
              ['LinkedIn', linkedin ? <a key="l" href={linkedin} target="_blank" rel="noopener noreferrer nofollow" className="break-all text-emerald-soft hover:underline">{linkedin}</a> : (a.linkedin || '—')],
              ['Also applying for SecureHer', a.secureHer ? 'Yes' : 'No']]} />
          </Card>
          <Card title="Answers">
            <dl className="space-y-4">{answers.map(([q, v]) => <div key={q}><dt className="text-[12.5px] font-semibold text-paper/55">{q}</dt><dd className="mt-1 whitespace-pre-line text-[14px] text-paper/85">{v || <span className="text-paper/35">No answer</span>}</dd></div>)}</dl>
          </Card>
        </div>
        <div className="space-y-5">
          {a.status === 'approved' ? (
            <Card title="Approved"><p className="text-[14px]">This applicant is ambassador {member ? <Link href={`/admin/ambassadors/members/${a.member}`} className="font-semibold text-emerald-soft hover:underline">{member.ambassadorId}</Link> : '(record removed)'}.</p></Card>
          ) : (<>
            <Card title="Review">
              <ActionForm action={reviewApplication} className="space-y-3">
                <input type="hidden" name="id" value={id} />
                <Field label="Status"><select name="status" defaultValue={a.status} className={inputCls}>{APPLICATION_STATUSES.filter((s) => s[0] !== 'approved').map((s) => <option key={s[0]} value={s[0]}>{s[1]}</option>)}</select></Field>
                <Field label="Score (0–10)" hint="Your own rating, to sort the shortlist."><input name="score" type="number" min={0} max={10} defaultValue={a.score} className={inputCls} /></Field>
                <Field label="Internal notes" hint="Only staff see this."><textarea name="notes" rows={4} maxLength={2000} defaultValue={a.notes} className={inputCls} /></Field>
                <SubmitButton variant="secondary">Save review</SubmitButton>
                {a.reviewedBy && <p className="text-[12px] text-paper/40">Last reviewed by {a.reviewedBy}, {fmtDate(a.reviewedAt)}</p>}
              </ActionForm>
            </Card>
            {can(user, 'amb.members') ? (
              <Card title="Approve and create account" description="Creates the account and the permanent ambassador ID, then emails the sign-in details.">
                <ActionForm action={approveApplication} className="space-y-3">
                  <input type="hidden" name="id" value={id} />
                  <Field label="Unit" hint="Where they belong: a campus, a city… Can be set later."><UnitSelect units={units} empty="Not assigned yet" /></Field>
                  <Field label="Designation" hint="Used only when a unit is chosen."><select name="designation" className={inputCls}><option value="">Ambassador</option>{desigs.filter((d) => d.name !== 'Ambassador').map((d) => <option key={String(d._id)} value={String(d._id)}>{d.name}</option>)}</select></Field>
                  <label className="flex items-center gap-2 text-[13.5px]"><input type="checkbox" name="sendEmail" defaultChecked /> Email the sign-in details</label>
                  {!mailConfigured() && <Notice tone="warn">Email is not set up. The temporary password will be shown to you once after approving.</Notice>}
                  <SubmitButton pendingText="Creating…">Approve {a.name.split(' ')[0]}</SubmitButton>
                </ActionForm>
              </Card>
            ) : <Notice>Approving creates an account. Ask someone with the “manage members” permission.</Notice>}
          </>)}
        </div>
      </div>
    </>
  );
}
