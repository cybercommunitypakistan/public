// FILE: modules/ambassadors/portal/Nav.tsx — fixed sidebar of the ambassador portal (drawer on phones)
'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import { logout } from '@/app/admin/_actions/auth';
import { cx } from '@/components/admin/ui';

export type NavGroup = { title: string; items: { href: string; label: string; icon: string; count?: number }[] };

export default function PortalNav({ groups, me, staff }: { groups: NavGroup[]; me: { name: string; id: string; title: string; photo: string | null }; staff: boolean }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const current = groups.flatMap((g) => g.items.map((i) => i.href)).filter((h) => path === h || (h !== '/portal' && path.startsWith(`${h}/`))).sort((a, b) => b.length - a.length)[0];
  return (
    <>
      <div className="fixed inset-x-0 top-0 z-40 flex h-14 items-center justify-between border-b border-white/[0.06] bg-ink px-4 lg:hidden">
        <span className="text-[14px] font-bold">CCP Ambassadors</span>
        <button onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-controls="portal-nav" className="rounded-lg border border-white/12 px-3 py-1.5 text-[12.5px]">{open ? 'Close' : 'Menu'}</button>
      </div>
      {open && <div className="fixed inset-0 z-40 bg-black/60 lg:hidden" onClick={() => setOpen(false)} />}
      <aside id="portal-nav" className={cx('fixed inset-y-0 left-0 z-50 w-[248px] border-r border-white/[0.06] bg-ink lg:translate-x-0', open ? 'translate-x-0' : '-translate-x-full')}>
        <nav className="flex h-full flex-col" aria-label="Portal">
          <Link href="/portal" className="flex h-[60px] shrink-0 items-center gap-3 border-b border-white/[0.06] px-5">
            <span className="grid size-8 place-items-center rounded-lg bg-emerald text-ink"><svg viewBox="0 0 24 24" className="size-[18px]" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 3 4 6v6c0 4.5 3.4 8.3 8 9 4.6-.7 8-4.5 8-9V6l-8-3Z" /></svg></span>
            <span className="text-[14px] font-bold tracking-tight">CCP Ambassadors</span>
          </Link>
          <div className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
            {groups.map((g) => (
              <div key={g.title}>
                <p className="px-3 pb-1.5 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-paper/35">{g.title}</p>
                {g.items.map((i) => (
                  <Link key={i.href} href={i.href} onClick={() => setOpen(false)} aria-current={i.href === current ? 'page' : undefined}
                    className={cx('flex items-center gap-3 rounded-lg px-3 py-[7px] text-[13.5px]', i.href === current ? 'bg-emerald/15 font-semibold text-paper' : 'text-paper/65 hover:bg-white/[0.05] hover:text-paper')}>
                    <svg viewBox="0 0 24 24" className={cx('size-[17px] shrink-0', i.href === current ? 'text-emerald-soft' : 'text-paper/40')} fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={i.icon} /></svg>
                    <span className="flex-1">{i.label}</span>
                    {i.count ? <span className="rounded-md bg-emerald/25 px-1.5 text-[11px] font-bold text-emerald-soft">{i.count > 99 ? '99+' : i.count}</span> : null}
                  </Link>
                ))}
              </div>
            ))}
          </div>
          <div className="shrink-0 border-t border-white/[0.06] p-3">
            <Link href="/portal/profile" onClick={() => setOpen(false)} className="flex items-center gap-3 rounded-lg px-2 py-2 hover:bg-white/[0.05]">
              {me.photo ? <img src={me.photo} alt="" className="size-9 rounded-full object-cover" /> : <span className="grid size-9 place-items-center rounded-full bg-emerald/20 text-[13px] font-bold text-emerald-soft">{me.name.charAt(0).toUpperCase()}</span>}
              <span className="min-w-0"><span className="block truncate text-[13px] font-semibold">{me.name}</span><span className="block truncate text-[11.5px] text-paper/45">{me.id} · {me.title}</span></span>
            </Link>
            <div className="mt-1 flex gap-1">
              {staff && <Link href="/admin" className="flex-1 rounded-lg px-3 py-1.5 text-center text-[12px] text-paper/55 hover:bg-white/[0.05] hover:text-paper">Admin panel</Link>}
              <form action={logout} className="flex-1"><button className="w-full rounded-lg px-3 py-1.5 text-[12px] text-paper/55 hover:bg-rose/10 hover:text-rose">Sign out</button></form>
            </div>
          </div>
        </nav>
      </aside>
    </>
  );
}
