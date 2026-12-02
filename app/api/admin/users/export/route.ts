// FILE: app/api/admin/users/export/route.ts — CSV of accounts (no secrets) + a sample import file
import { NextResponse, type NextRequest } from 'next/server';
import { authorize } from '@/lib/auth/guard';
import { db } from '@/lib/db';
import { Role, User } from '@/lib/models';
import { audit } from '@/lib/audit';
import { csvResponse, toCsv } from '@/lib/csv';

export async function GET(req: NextRequest) {
  const auth = await authorize('users.manage');
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: 403 });
  if (req.nextUrl.searchParams.get('sample')) return csvResponse('sample-users', toCsv(['name', 'email', 'role'], [['Example Person', 'person@example.com', 'Editor']]));
  await db.connect();
  const roles = new Map((await Role.find().select('name').lean()).map((r) => [String(r._id), r.name]));
  const users = await User.find().sort({ createdAt: 1 }).limit(20000).lean();
  await audit(auth.user, 'user.export', 'users', { rows: users.length });
  return csvResponse('users', toCsv(['name', 'email', 'role', 'status', 'created', 'last_sign_in', 'must_change_password'],
    users.map((u) => [u.name, u.email, roles.get(String(u.role)) ?? '', u.status, u.createdAt, u.lastLoginAt ?? '', Boolean(u.mustChangePassword)])));
}
