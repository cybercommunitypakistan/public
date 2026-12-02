'use server';
// =============================================================================
// FILE: app/admin/_actions/users-bulk.ts — bulk actions + CSV import for staff accounts
// Same privilege rules as editing one user: you can never touch someone with
// more rights than you, never hand out rights you don't have, never disable
// yourself, and at least one active owner always remains.
// =============================================================================
import { db } from '@/lib/db';
import { Role, User } from '@/lib/models';
import { authorize } from '@/lib/auth/guard';
import { hashPassword, tempPassword } from '@/lib/auth/password';
import { revokeUserSessions } from '@/lib/auth/session';
import { audit } from '@/lib/audit';
import { parseCsv, pick } from '@/lib/csv';
import { sendMail } from '@/lib/mail';
import { fail, isId, ok, str } from '@/lib/admin/result';
import type { ActionState } from '@/components/admin/ActionForm';

const site = () => (process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000').replace(/\/$/, '');
const within = (perms: string[], actor: string[]) => perms.every((p) => actor.includes(p));

export async function usersBulk(_p: ActionState, fd: FormData): Promise<ActionState> {
  const auth = await authorize('users.manage'); if (!auth.ok) return fail(auth.error);
  const ids = fd.getAll('ids').map(String).filter(isId).slice(0, 200), action = str(fd, 'bulk', 20), roleId = str(fd, 'role', 24);
  if (!ids.length) return fail('Select at least one user.');
  await db.connect();
  const actor = auth.user.permissions as string[];
  const users = await User.find({ _id: { $in: ids } }).populate<{ role: { _id: unknown; slug: string; permissions: string[] } | null }>('role', 'slug permissions').lean();
  const skipped: string[] = [];
  const allowed = users.filter((u) => {
    if (String(u._id) === auth.user.id) { skipped.push(`${u.email}: that is you`); return false; }
    if (!u.role || !within(u.role.permissions, actor)) { skipped.push(`${u.email}: has more rights than you`); return false; }
    return true;
  });
  const owner = await Role.findOne({ slug: 'owner' }).select('_id').lean();
  const ownersLeft = async (removing: string[]) => User.countDocuments({ role: owner?._id, status: 'active', _id: { $nin: removing } });
  const touchedOwners = allowed.filter((u) => u.role?.slug === 'owner').map((u) => String(u._id));
  const note = () => (skipped.length ? `\nSkipped:\n${skipped.slice(0, 10).join('\n')}` : '');
  const target = allowed.map((u) => u._id);

  if (action === 'disable' || action === 'role') {
    if (touchedOwners.length && (await ownersLeft(touchedOwners)) < 1) return fail('There must always be at least one active owner.');
  }
  if (action === 'disable' || action === 'enable') {
    await User.updateMany({ _id: { $in: target } }, { $set: { status: action === 'disable' ? 'disabled' : 'active', ...(action === 'enable' ? { failedLogins: 0, lockedUntil: null } : {}) } });
    if (action === 'disable') for (const u of allowed) await revokeUserSessions(String(u._id));
  } else if (action === 'signout') {
    for (const u of allowed) await revokeUserSessions(String(u._id));
  } else if (action === 'role') {
    const role = isId(roleId) ? await Role.findById(roleId).lean() : null;
    if (!role) return fail('Choose the role to give them (next to the action).');
    if (!within(role.permissions, actor)) return fail('You can’t assign a role with more rights than your own.');
    await User.updateMany({ _id: { $in: target } }, { $set: { role: role._id } });
    for (const u of allowed) await revokeUserSessions(String(u._id));
  } else return fail('Choose what to do with the selected users.');
  await audit(auth.user, `user.bulk.${action}`, 'users', { count: allowed.length, role: roleId || undefined });
  const done = `${allowed.length} user(s) updated.${note()}`;
  return allowed.length ? ok(done) : fail(done.trim());
}

/** CSV: name, email, role (role name or slug). Each row gets a temporary password that must be changed at first sign-in. */
export async function importUsers(_p: ActionState, fd: FormData): Promise<ActionState> {
  const auth = await authorize('users.manage'); if (!auth.ok) return fail(auth.error);
  const { rows } = parseCsv(String(fd.get('csv') ?? ''), 101);
  if (!rows.length) return fail('The file has no rows.');
  if (rows.length > 100) return fail('Import at most 100 users per file.');
  await db.connect();
  const roles = await Role.find().lean();
  const actor = auth.user.permissions as string[];
  const made: string[] = [], manual: string[] = [], problems: string[] = [];
  for (const [i, r] of rows.entries()) {
    const name = pick(r, ['name', 'full name']).slice(0, 80), email = pick(r, ['email']).toLowerCase().slice(0, 254), roleName = pick(r, ['role']).toLowerCase();
    const role = roles.find((x) => x.slug === roleName || x.name.toLowerCase() === roleName);
    if (name.length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) { problems.push(`Row ${i + 2}: name or email is missing or not valid`); continue; }
    if (!role) { problems.push(`Row ${i + 2} (${email}): no role called “${roleName || '—'}”`); continue; }
    if (!within(role.permissions, actor)) { problems.push(`Row ${i + 2} (${email}): the role “${role.name}” has more rights than you`); continue; }
    if (await User.exists({ email })) { problems.push(`Row ${i + 2} (${email}): already has an account`); continue; }
    const password = tempPassword();
    await User.create({ name, email, role: role._id, passwordHash: await hashPassword(password), mustChangePassword: true });
    made.push(email);
    const area = role.permissions.includes('dashboard.view') ? 'admin' : 'portal';
    const mailed = await sendMail(email, 'Your CCP account', [`Hi ${name},`, `An account was created for you (${role.name}).`, `Sign in at ${site()}/${area}/login`, `Email: ${email}`, `Temporary password: ${password}`, 'You will be asked to choose your own password straight away.']);
    if (!mailed) manual.push(`${email}  →  ${password}`);
  }
  await audit(auth.user, 'user.import', 'users', { created: made.length, problems: problems.length });
  const msg = `${made.length} user(s) created.${problems.length ? `\n${problems.slice(0, 20).join('\n')}` : ''}${manual.length ? `\n\nEmail could not be sent for ${manual.length} account(s). Pass these on yourself — they are shown only once:\n${manual.join('\n')}` : ''}`;
  return made.length ? ok(msg) : fail(msg);
}
