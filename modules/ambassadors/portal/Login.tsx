// FILE: modules/ambassadors/portal/Login.tsx — ambassador sign-in (same hardened login action as the admin panel)
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth/session';
import { HONEYPOT_FIELD, TIMING_FIELD, issueFormToken } from '@/lib/security/guard';
import { hasDatabase } from '@/lib/db';
import LoginForm from '@/app/admin/login/LoginForm';
import { logout } from '@/app/admin/_actions/auth';
import { getMe } from '../access';

export const metadata = { title: 'Sign in' };

export default async function PortalLogin({ searchParams }: { searchParams: Promise<{ why?: string }> }) {
  const { why } = await searchParams;
  const user = hasDatabase ? await getCurrentUser() : null;
  if (user && (await getMe()).me) redirect('/portal');
  return (
    <main className="grid min-h-screen place-items-center px-4 py-12">
      <div className="w-full max-w-[400px]">
        <div className="mb-7 text-center">
          <div className="mx-auto grid size-12 place-items-center rounded-xl bg-emerald text-ink"><svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 3 4 6v6c0 4.5 3.4 8.3 8 9 4.6-.7 8-4.5 8-9V6l-8-3Z" /></svg></div>
          <h1 className="mt-4 text-[24px] font-bold tracking-tight">Ambassador portal</h1>
          <p className="mt-1 text-[13.5px] text-paper/55">Cyber Community of Pakistan</p>
        </div>
        <div className="rounded-2xl border border-white/[0.08] bg-ink-2 p-6">
          {user ? (
            <div className="space-y-4 text-[14px]">
              <p role="alert" className="text-paper/80">{why === 'no_access'
                ? 'Your ambassador account is not active at the moment, so the portal is closed for you. If you think this is a mistake, contact your lead or the programme team.'
                : <>You are signed in as <b>{user.email}</b>, but this account has no ambassador record.</>}</p>
              <div className="flex gap-2">{user.permissions.includes('dashboard.view') && <Link href="/admin" className="rounded-lg bg-emerald px-4 py-2 text-[13.5px] font-bold text-ink">Go to the admin panel</Link>}
                <form action={logout}><button className="rounded-lg border border-white/12 px-4 py-2 text-[13.5px]">Sign out</button></form></div>
            </div>
          ) : hasDatabase ? <LoginForm token={issueFormToken()} trapName={HONEYPOT_FIELD} timingName={TIMING_FIELD} /> : <p className="text-sm text-rose">The portal is not available right now.</p>}
        </div>
        <p className="mt-5 text-center text-[12.5px] leading-relaxed text-paper/45">First time? Use the email address and temporary password from your welcome email.<br />Forgot your password? Ask your lead or the programme team to reset it.</p>
        <p className="mt-3 text-center text-[12.5px]"><Link href="/" className="text-paper/45 hover:text-paper">← Back to the website</Link></p>
      </div>
    </main>
  );
}
