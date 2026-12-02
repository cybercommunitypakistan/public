// =============================================================================
// FILE: modules/ambassadors/components/ui.tsx — small display pieces shared by admin + portal (server-safe)
// =============================================================================
import Link from 'next/link';
import type { ReactNode } from 'react';
import { Badge, fmtDate, inputCls } from '@/components/admin/ui';
import { Avatar } from '@/components/admin/kit';
import { REVIEW_STATUSES, statusMeta } from '../config';

type Tone = 'green' | 'amber' | 'red' | 'blue' | 'neutral';
export const photoUrl = (m: { _id: unknown; photoKey?: string | null; photoV?: number }) => (m.photoKey ? `/api/amb/photo/${m._id}?v=${m.photoV ?? 0}` : null);
export const fileUrl = (key: string) => `/api/amb/file?key=${encodeURIComponent(key)}`;

export function Person({ m, href, sub, size = 36 }: { m: { _id: unknown; name: string; ambassadorId?: string; photoKey?: string | null; photoV?: number }; href?: string; sub?: ReactNode; size?: number }) {
  const body = (
    <span className="flex min-w-0 items-center gap-3">
      <Avatar src={photoUrl(m)} name={m.name} size={size} />
      <span className="min-w-0">
        <span className="block truncate font-medium text-paper">{m.name}</span>
        <span className="block truncate text-[12px] text-paper/50">{sub ?? m.ambassadorId}</span>
      </span>
    </span>
  );
  return href ? <Link href={href} className="block hover:[&_span>span:first-child]:text-emerald-soft">{body}</Link> : body;
}
export function StatusBadge({ list, value }: { list: [string, string, Tone][]; value: string }) {
  const m = statusMeta(list, value);
  return <Badge tone={m[2] as Tone}>{m[1]}</Badge>;
}
export function ReviewBadge({ status }: { status: string }) {
  const m = REVIEW_STATUSES[status] ?? [status, 'neutral'];
  return <Badge tone={m[1]}>{m[0]}</Badge>;
}
export const SecureHerTag = () => <span className="rounded-md border border-fuchsia-300/30 bg-fuchsia-400/10 px-1.5 py-0.5 text-[11px] font-semibold text-fuchsia-200">SecureHer</span>;

/** What a member handed in: text, links, files. Links open in a new tab without passing the referrer. */
export function EvidenceView({ note, links, files }: { note?: string; links?: string[]; files?: { key: string; name: string }[] }) {
  return (
    <div className="space-y-2 text-[13.5px]">
      {note && <p className="whitespace-pre-line text-paper/80">{note}</p>}
      {(links?.length || files?.length) ? (
        <ul className="flex flex-wrap gap-2">
          {links?.map((l) => <li key={l}><a href={l} target="_blank" rel="noopener noreferrer nofollow" className="inline-block max-w-[280px] truncate rounded-md border border-white/10 px-2 py-1 align-bottom text-[12.5px] text-emerald-soft hover:bg-white/[0.05]">↗ {l.replace(/^https?:\/\//, '')}</a></li>)}
          {files?.map((f) => <li key={f.key}><a href={fileUrl(f.key)} target="_blank" rel="noopener" className="inline-block max-w-[240px] truncate rounded-md border border-white/10 px-2 py-1 align-bottom text-[12.5px] text-emerald-soft hover:bg-white/[0.05]">📎 {f.name}</a></li>)}
        </ul>
      ) : null}
    </div>
  );
}
export function Feedback({ text, by, at }: { text?: string; by?: string; at?: Date | null }) {
  if (!text) return null;
  return <p className="mt-2 rounded-lg border border-white/[0.08] bg-white/[0.03] px-3 py-2 text-[13px] text-paper/75"><span className="font-semibold text-paper/90">{by || 'Reviewer'}</span>{at ? ` · ${fmtDate(at)}` : ''}: {text}</p>;
}

export type UnitOpt = { id: string; label: string; type?: string };
export function UnitSelect({ name = 'unit', units, value, label = 'Unit', empty, required, className }: { name?: string; units: UnitOpt[]; value?: string; label?: string; empty?: string; required?: boolean; className?: string }) {
  return (
    <select name={name} defaultValue={value ?? ''} aria-label={label} required={required} className={`${inputCls} ${className ?? ''}`}>
      <option value="">{empty ?? `Choose ${label.toLowerCase()}…`}</option>
      {units.map((u) => <option key={u.id} value={u.id}>{u.label}</option>)}
    </select>
  );
}
export const Lbl = ({ children }: { children: ReactNode }) => <span className="mb-1.5 block text-[12.5px] font-medium text-paper/70">{children}</span>;
export const dateInput = (d?: Date | null) => (d ? new Date(d.getTime() + 5 * 3600_000).toISOString().slice(0, 10) : '');
export const overdue = (d?: Date | null) => Boolean(d && d.getTime() < Date.now());
