// =============================================================================
// FILE: app/admin/(panel)/layout.tsx — authenticated shell
// Fixed sidebar on the left, content scrolls on its own. Every page below also
// checks its own permission; this only requires an account with admin access.
// =============================================================================
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { can, requireUser } from '@/lib/auth/guard';
import Sidebar from '@/components/admin/Sidebar';

export default async function PanelLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  if (!can(user, 'dashboard.view')) redirect('/portal'); // ambassador accounts belong in the portal
  // an account created with a temporary password must replace it before doing anything else
  if (user.mustChangePassword && !((await headers()).get('x-pathname') ?? '').startsWith('/admin/account')) redirect('/admin/account?first=1');
  return (
    <div className="min-h-screen">
      <Sidebar user={{ name: user.name, email: user.email, role: user.roleName, permissions: user.permissions }} />
      <div className="min-w-0 lg:pl-[248px]">
        <main className="mx-auto max-w-[1320px] px-4 pb-16 pt-[72px] sm:px-6 lg:px-8 lg:pt-8">{children}</main>
      </div>
    </div>
  );
}
