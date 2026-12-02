// =============================================================================
// FILE: components/admin/kit.tsx — list-page building blocks (server-safe)
// Stat tiles, link tabs, a GET filter bar, pagination and small helpers used by
// the admin panel and the ambassador portal.
// =============================================================================
import Link from 'next/link';
import type { ReactNode } from 'react';
import { cx, inputCls } from './ui';

export function Stat({ label, value, hint, href, tone }: { label: string; value: ReactNode; hint?: string; href?: string; tone?: 'warn' | 'bad' }) {
  const body = (
    <>
      <p className="text-[12px] font-medium text-paper/55">{label}</p>
      <p className={cx('mt-1 text-[26px] font-bold leading-none tracking-tight', tone === 'warn' ? 'text-amber-200' : tone === 'bad' ? 'text-rose' : 'text-paper')}>{value}</p>
      {hint && <p className="mt-1.5 text-[12px] text-paper/45">{hint}</p>}
    </>
  );
  const cls = 'block rounded-xl border border-white/[0.08] bg-ink-2 p-4';
  return href ? <Link href={href} className={cx(cls, 'hover:border-emerald/50')}>{body}</Link> : <div className={cls}>{body}</div>;
}

export function Tabs({ tabs, current }: { tabs: { href: string; label: string; count?: number }[]; current: string }) {
  return (
    <div className="mb-5 flex gap-1 overflow-x-auto border-b border-white/[0.08]" role="tablist">
      {tabs.map((t) => (
        <Link key={t.href} href={t.href} role="tab" aria-selected={t.href === current}
          className={cx('-mb-px flex shrink-0 items-center gap-2 border-b-2 px-3 py-2.5 text-[13.5px]', t.href === current ? 'border-emerald font-semibold text-paper' : 'border-transparent text-paper/55 hover:text-paper')}>
          {t.label}
          {t.count !== undefined && <span className={cx('rounded-md px-1.5 text-[11px]', t.count ? 'bg-white/10 text-paper/80' : 'text-paper/35')}>{t.count}</span>}
        </Link>
      ))}
    </div>
  );
}

/** Plain GET form: filters live in the URL, so lists can be bookmarked and shared. */
export function FilterBar({ children, action, reset }: { children: ReactNode; action?: string; reset?: string }) {
  return (
    <form method="get" action={action} className="mb-4 flex flex-wrap items-end gap-2">
      {children}
      <button className="rounded-lg border border-white/12 bg-white/[0.05] px-3.5 py-2 text-[13.5px] font-semibold hover:bg-white/[0.09]">Filter</button>
      {reset && <Link href={reset} className="px-2 py-2 text-[13px] text-paper/50 hover:text-paper">Clear</Link>}
    </form>
  );
}
export function Search({ defaultValue, placeholder = 'Search…', name = 'q' }: { defaultValue?: string; placeholder?: string; name?: string }) {
  return <input type="search" name={name} defaultValue={defaultValue} placeholder={placeholder} aria-label={placeholder} className={cx(inputCls, '!w-auto min-w-[220px] flex-1 sm:max-w-xs')} />;
}
export function Select({ name, value, options, label, className }: { name: string; value?: string; label: string; options: (string | [string, string])[]; className?: string }) {
  return (
    <select name={name} defaultValue={value ?? ''} aria-label={label} className={cx(inputCls, '!w-auto', className)}>
      <option value="">{label}: all</option>
      {options.map((o) => { const [v, l] = Array.isArray(o) ? o : [o, o]; return <option key={v} value={v}>{l}</option>; })}
    </select>
  );
}

export function Pagination({ page, pages, total, params, path }: { page: number; pages: number; total: number; params: Record<string, string | undefined>; path: string }) {
  if (total === 0) return null;
  const href = (p: number) => { const q = new URLSearchParams(); for (const [k, v] of Object.entries(params)) if (v) q.set(k, v); if (p > 1) q.set('page', String(p)); const s = q.toString(); return s ? `${path}?${s}` : path; };
  if (pages <= 1) return <p className="border-t border-white/[0.07] px-4 py-3 text-[12.5px] text-paper/45">{total} total</p>;
  const link = 'rounded-lg border border-white/12 px-3 py-1.5 text-[12.5px] font-semibold hover:bg-white/[0.06]';
  return (
    <nav aria-label="Pages" className="flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.07] px-4 py-3 text-[12.5px] text-paper/55">
      <span>{total} total · page {page} of {pages}</span>
      <span className="flex gap-2">
        {page > 1 && <Link href={href(page - 1)} className={link}>← Previous</Link>}
        {page < pages && <Link href={href(page + 1)} className={link}>Next →</Link>}
      </span>
    </nav>
  );
}
export const PAGE_SIZE = 50;
export const pageOf = (v: string | undefined) => Math.max(1, Math.min(10_000, parseInt(v ?? '1', 10) || 1));

export function Notice({ tone = 'info', children }: { tone?: 'info' | 'warn' | 'ok' | 'bad'; children: ReactNode }) {
  const t = { info: 'border-sky-400/30 bg-sky-400/10 text-sky-100', warn: 'border-amber-400/30 bg-amber-400/10 text-amber-100', ok: 'border-emerald/30 bg-emerald/10 text-emerald-soft', bad: 'border-rose/30 bg-rose/10 text-rose' }[tone];
  return <div className={cx('mb-5 rounded-lg border px-4 py-3 text-[13.5px] leading-relaxed', t)}>{children}</div>;
}

export function DefList({ items }: { items: [string, ReactNode][] }) {
  return (
    <dl className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2">
      {items.filter(([, v]) => v !== null && v !== undefined && v !== '').map(([k, v]) => (
        <div key={k} className="min-w-0"><dt className="text-[12px] text-paper/45">{k}</dt><dd className="mt-0.5 break-words text-[14px] text-paper/90">{v}</dd></div>
      ))}
    </dl>
  );
}

export function Avatar({ src, name, size = 36 }: { src?: string | null; name: string; size?: number }) {
  return src
    // eslint-disable-next-line @next/next/no-img-element
    ? <img src={src} alt="" width={size} height={size} loading="lazy" className="shrink-0 rounded-full bg-white/10 object-cover" style={{ width: size, height: size }} />
    : <span aria-hidden className="grid shrink-0 place-items-center rounded-full bg-emerald/20 font-bold text-emerald-soft" style={{ width: size, height: size, fontSize: size * 0.4 }}>{(name.match(/\p{L}/u)?.[0] ?? '?').toUpperCase()}</span>;
}
