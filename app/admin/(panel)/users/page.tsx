// FILE: app/admin/(panel)/users/page.tsx — accounts: search, filter, bulk actions, CSV import / export
import Link from 'next/link';
import { requirePermission } from '@/lib/auth/guard';
import { db } from '@/lib/db';
import { Role, User } from '@/lib/models';
import { Badge, Card, EmptyState, LinkButton, PageHeader, Table, Td, fmtDate, inputCls } from '@/components/admin/ui';
import { Avatar, FilterBar, PAGE_SIZE, Pagination, Search, Select, pageOf } from '@/components/admin/kit';
import { BulkForm, CsvImport, RowCheck } from '@/components/admin/Bulk';
import { importUsers, usersBulk } from '../../_actions/users-bulk';

export const metadata = { title: 'Users' };
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export default async function UsersPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const me = await requirePermission('users.manage');
  const sp = await searchParams;
  const page = pageOf(sp.page);
  await db.connect();
  const roles = await Role.find().sort({ name: 1 }).select('name slug permissions').lean();
  const portalOnly = roles.filter((r) => !r.permissions.includes('dashboard.view')).map((r) => r._id);
  const f: Record<string, unknown> = {};
  const q = (sp.q ?? '').trim().slice(0, 80);
  if (q) { const r = new RegExp(esc(q), 'i'); f.$or = [{ name: r }, { email: r }]; }
  if (sp.status === 'active' || sp.status === 'disabled') f.status = sp.status;
  const role = roles.find((r) => String(r._id) === sp.role);
  if (role) f.role = role._id; else if (sp.show !== 'all') f.role = { $nin: portalOnly };   // ambassadors are managed in their own module
  const [users, total, hidden] = await Promise.all([
    User.find(f).sort({ createdAt: 1 }).skip((page - 1) * PAGE_SIZE).limit(PAGE_SIZE).populate<{ role: { name: string; slug: string } | null }>('role', 'name slug').lean(),
    User.countDocuments(f), User.countDocuments({ role: { $in: portalOnly } }),
  ]);
  const assignable = roles.filter((r) => r.permissions.every((p) => (me.permissions as string[]).includes(p)));
  return (
    <>
      <PageHeader eyebrow="Administration" title="Users" description="Everyone who can sign in. What they can do is decided by their role."
        actions={<><a href="/api/admin/users/export" className="rounded-lg border border-white/12 px-3.5 py-2 text-[13.5px] font-semibold hover:bg-white/[0.06]">Export CSV</a><LinkButton href="/admin/users/new">Add user</LinkButton></>} />
      <FilterBar reset="/admin/users">
        <Search defaultValue={sp.q} placeholder="Name or email" />
        <Select name="role" label="Role" value={sp.role} options={roles.map((r) => [String(r._id), r.name] as [string, string])} />
        <Select name="status" label="Status" value={sp.status} options={[['active', 'Active'], ['disabled', 'Disabled']]} />
        <Select name="show" label="Show" value={sp.show} options={[['all', 'Include portal-only accounts']]} />
      </FilterBar>
      {hidden > 0 && sp.show !== 'all' && !role && <p className="mb-3 text-[13px] text-paper/55">{hidden} portal-only account(s) (ambassadors) are hidden here; manage them under <Link href="/admin/ambassadors/members" className="text-emerald-soft underline">Ambassador programme → Members</Link>.</p>}
      <Card padded={false}>
        {users.length ? (
          <BulkForm action={usersBulk}
            actions={[['role', 'Change role'], ['enable', 'Enable'], ['disable', 'Disable', 'Disable {n} account(s)? They are signed out immediately.'], ['signout', 'Sign out everywhere', 'Sign {n} user(s) out of every device?']]}
            extra={<select name="role" defaultValue="" aria-label="New role" className={`${inputCls} !w-auto !py-1.5 text-[13px]`}><option value="">Role (for “change role”)…</option>{assignable.map((r) => <option key={String(r._id)} value={String(r._id)}>{r.name}</option>)}</select>}>
            <Table head={['', 'Name', 'Role', 'Status', 'Last sign-in', '']}>
              {users.map((u) => {
                const locked = u.lockedUntil && new Date(u.lockedUntil).getTime() > Date.now();
                return (
                  <tr key={String(u._id)} className="hover:bg-white/[0.03]">
                    <Td className="w-8">{String(u._id) === me.id ? null : <RowCheck id={String(u._id)} label={u.name} />}</Td>
                    <Td><div className="flex items-center gap-3"><Avatar name={u.name} size={32} />
                      <span className="min-w-0"><Link href={`/admin/users/${u._id}`} className="font-medium text-paper hover:text-emerald-soft">{u.name}</Link>{String(u._id) === me.id && <span className="ml-2 text-[11px] text-paper/40">(you)</span>}<span className="block truncate text-[12px] text-paper/45">{u.email}</span></span></div></Td>
                    <Td><Badge tone={u.role?.slug === 'owner' ? 'blue' : 'neutral'}>{u.role?.name ?? '—'}</Badge></Td>
                    <Td>{locked ? <Badge tone="amber">Locked</Badge> : <Badge tone={u.status === 'active' ? 'green' : 'red'}>{u.status === 'active' ? 'Active' : 'Disabled'}</Badge>}{u.mustChangePassword && <span className="mt-1 block text-[11.5px] text-paper/40">temporary password</span>}</Td>
                    <Td className="whitespace-nowrap text-paper/55">{fmtDate(u.lastLoginAt, true)}</Td>
                    <Td className="text-right"><Link href={`/admin/users/${u._id}`} className="text-[12.5px] text-paper/55 hover:text-paper">Edit</Link></Td>
                  </tr>
                );
              })}
            </Table>
          </BulkForm>
        ) : <div className="p-5"><EmptyState title="Nobody matches these filters" /></div>}
        <Pagination page={page} pages={Math.ceil(total / PAGE_SIZE)} total={total} params={sp} path="/admin/users" />
      </Card>
      <Card title="Import users from a sheet" description="Creates an account per row with a temporary password, emailed to them. They must choose their own password at first sign-in. Up to 100 rows." className="mt-5">
        <CsvImport action={importUsers} columns={['name', 'email', 'role']} sampleHref="/api/admin/users/export?sample=1" hint="“role” is the role’s name, e.g. Editor. You can only give roles that have no more rights than your own." buttonLabel="Create" />
      </Card>
    </>
  );
}
