// FILE: modules/ambassadors/admin/Applications.tsx — applications: open/close recruitment, review, bulk decide, import from Google Forms
import Link from 'next/link';
import { can, requirePermission } from '@/lib/auth/guard';
import { db } from '@/lib/db';
import { Card, EmptyState, PageHeader, Table, Td, fmtDate } from '@/components/admin/ui';
import { FilterBar, Notice, PAGE_SIZE, Pagination, Search, Select, Tabs, pageOf } from '@/components/admin/kit';
import { BulkForm, CsvImport, RowCheck } from '@/components/admin/Bulk';
import ConfirmAction from '@/components/admin/ConfirmAction';
import { mailConfigured } from '@/lib/mail';
import { APPLICATION_STATUSES, CYBER_LEVELS, DOMAINS } from '../config';
import { Application } from '../models';
import { applicationFilter } from '../query';
import { applicationsOpen, getSettings, unitOptions } from '../service';
import { applicationsBulk, importApplications } from '../actions/people';
import { setApplicationsOpen } from '../actions/structure';
import { SecureHerTag, StatusBadge, UnitSelect } from '../components/ui';

export const metadata = { title: 'Applications' };
const PATH = '/admin/ambassadors/applications';

export default async function Applications({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requirePermission('amb.applications');
  const sp = await searchParams;
  const page = pageOf(sp.page), filter = applicationFilter(sp);
  await db.connect();
  const [settings, rows, total, counts, units] = await Promise.all([
    getSettings(), Application.find(filter).sort({ submittedAt: -1 }).skip((page - 1) * PAGE_SIZE).limit(PAGE_SIZE).lean(), Application.countDocuments(filter),
    Application.aggregate<{ _id: string; n: number }>([{ $group: { _id: '$status', n: { $sum: 1 } } }]), unitOptions(),
  ]);
  const n = (s: string) => counts.find((c) => c._id === s)?.n ?? 0;
  const open = applicationsOpen(settings);
  const qs = new URLSearchParams(Object.entries(sp).filter(([k, v]) => v && k !== 'page') as [string, string][]).toString();
  const current = sp.status ? `${PATH}?status=${sp.status}` : PATH;
  return (
    <>
      <PageHeader eyebrow="Ambassador programme" title="Applications" description="Applications from the public form and from your Google Forms sheet. Approving one creates the account, the permanent ambassador ID and the welcome email."
        actions={<>
          <a href={`/api/amb/export?what=applications${qs ? `&${qs}` : ''}`} className="rounded-lg border border-white/12 px-3.5 py-2 text-[13.5px] font-semibold hover:bg-white/[0.06]">Export CSV</a>
          <ConfirmAction action={setApplicationsOpen.bind(null, !open)} variant={open ? 'danger' : 'primary'} className="!px-3.5 !py-2 !text-[13.5px]" confirm={open ? 'Close applications? The public form will stop accepting entries.' : 'Open applications to the public?'}>{open ? 'Close applications' : 'Open applications'}</ConfirmAction>
        </>} />
      <div className="mb-5"><Notice tone={open ? 'ok' : 'info'}>{open
        ? <>Recruitment is <b>open</b>{settings.closesAt ? ` until ${fmtDate(settings.closesAt)}` : ''}. Public form: <a href="/ambassadors/apply" target="_blank" className="underline">/ambassadors/apply</a></>
        : <>Recruitment is <b>closed</b>. The public form shows your closed message. You can still import a sheet below.</>}
        {!mailConfigured() && <> Email is not set up (RESEND_API_KEY / MAIL_FROM), so temporary passwords will be shown to you instead of emailed.</>}</Notice></div>

      <Tabs current={current} tabs={[{ href: PATH, label: 'To decide', count: n('new') + n('review') + n('shortlisted') + n('waitlist') }, ...APPLICATION_STATUSES.map((s) => ({ href: `${PATH}?status=${s[0]}`, label: s[1], count: n(s[0]) })), { href: `${PATH}?status=all`, label: 'All' }]} />
      <FilterBar reset={current}>
        {sp.status && <input type="hidden" name="status" value={sp.status} />}
        <Search defaultValue={sp.q} placeholder="Name, email, city or institution" />
        <Select name="wing" label="Wing" value={sp.wing} options={[['secureher', 'SecureHer applicants']]} />
        <Select name="level" label="Level" value={sp.level} options={CYBER_LEVELS} />
        <Select name="domain" label="Domain" value={sp.domain} options={DOMAINS} />
      </FilterBar>
      <Card padded={false}>
        {rows.length ? (
          <BulkForm action={applicationsBulk}
            actions={[['review', 'Mark: under review'], ['shortlisted', 'Shortlist'], ['waitlist', 'Waitlist'], ...(can(user, 'amb.members') ? [['approve', 'Approve + create accounts', 'Create {n} ambassador account(s) and email their sign-in details?'] as [string, string, string]] : []),
              ['rejected', 'Not selected'], ['rejected_mail', 'Not selected + email them', 'Email {n} applicant(s) that they were not selected?'], ['delete', 'Delete', 'Delete {n} application(s) for good?']]}
            extra={<UnitSelect units={units} label="Unit" empty="When approving: assign to… (optional)" className="!w-auto max-w-[260px] !py-1.5 text-[13px]" />}>
            <Table head={['', 'Applicant', 'Where', 'Level · domain', 'Applied', 'Score', 'Status']}>
              {rows.map((a) => (
                <tr key={String(a._id)} className="hover:bg-white/[0.03]">
                  <Td className="w-8"><RowCheck id={String(a._id)} label={a.name} /></Td>
                  <Td><Link href={`${PATH}/${a._id}`} className="font-medium text-paper hover:text-emerald-soft">{a.name}</Link> {a.secureHer && <SecureHerTag />}<span className="block text-[12px] text-paper/45">{a.email}</span></Td>
                  <Td>{a.city || '—'}<span className="block max-w-[220px] truncate text-[12px] text-paper/45">{a.institution}</span></Td>
                  <Td>{a.level || '—'}<span className="block text-[12px] text-paper/45">{a.domain}</span></Td>
                  <Td className="whitespace-nowrap text-paper/60">{fmtDate(a.submittedAt)}<span className="block text-[12px] text-paper/35">{a.source === 'import' ? 'imported' : a.source}</span></Td>
                  <Td>{a.score ? `${a.score}/10` : <span className="text-paper/30">—</span>}</Td>
                  <Td><StatusBadge list={APPLICATION_STATUSES} value={a.status} /></Td>
                </tr>
              ))}
            </Table>
          </BulkForm>
        ) : <div className="p-5"><EmptyState title={qs ? 'Nothing matches these filters' : 'No applications waiting'} body="Open recruitment to receive applications on the website, or import your Google Forms sheet below." /></div>}
        <Pagination page={page} pages={Math.ceil(total / PAGE_SIZE)} total={total} params={sp} path={PATH} />
      </Card>

      <Card title="Import from Google Forms" description="In Google Sheets choose File → Download → Comma-separated values (.csv), then pick that file here. The column titles of your current form are recognised as they are." className="mt-5">
        <CsvImport action={importApplications} columns={['Full Name', 'Email Address', 'Whatsapp', 'City', 'Institution/Organization Name', '…']} sampleHref="/api/amb/export?what=sample-applications"
          hint="An email that already applied (or is already an ambassador) is skipped, so importing the same sheet again is safe." />
      </Card>
    </>
  );
}
