// FILE: modules/ambassadors/portal/Announcements.tsx — notifications for me + announcements for my units
import Link from 'next/link';
import { Card, EmptyState, PageHeader, fmtDate } from '@/components/admin/ui';
import ConfirmAction from '@/components/admin/ConfirmAction';
import { myUnitChain, requireMe } from '../access';
import { Announcement, Notification } from '../models';
import { markAllRead } from '../actions/portal';

export const metadata = { title: 'Announcements' };

export default async function Announcements() {
  const me = await requireMe();
  const chain = await myUnitChain();
  const [notes, anns] = await Promise.all([
    Notification.find({ member: me.member._id }).sort({ createdAt: -1 }).limit(40).lean(),
    Announcement.find({ $and: [{ $or: [{ units: { $size: 0 } }, { units: { $in: chain } }] }, ...(me.member.secureHer ? [] : [{ secureHerOnly: false }]), ...(me.isLeader ? [] : [{ leadersOnly: false }])] }).sort({ pinned: -1, createdAt: -1 }).limit(50).lean(),
  ]);
  const unread = notes.filter((n) => !n.readAt).length;
  return (
    <>
      <PageHeader eyebrow="Programme" title="Announcements" />
      <div className="grid gap-5 lg:grid-cols-5">
        <div className="space-y-3 lg:col-span-3">
          {anns.length ? anns.map((a) => (
            <Card key={String(a._id)}><p className="text-[15.5px] font-semibold">{a.pinned && '📌 '}{a.title}</p><p className="mt-1.5 whitespace-pre-line text-[14px] leading-relaxed text-paper/80">{a.body}</p><p className="mt-2.5 text-[12px] text-paper/40">{a.author} · {fmtDate(a.createdAt, true)}</p></Card>
          )) : <Card><EmptyState title="No announcements yet" body="News from the programme team and your leads appears here." /></Card>}
        </div>
        <Card title={`Notifications${unread ? ` (${unread} new)` : ''}`} className="self-start lg:col-span-2" actions={unread ? <ConfirmAction action={markAllRead} variant="ghost">Mark all read</ConfirmAction> : undefined}>
          {notes.length ? <ul className="divide-y divide-white/[0.06]">{notes.map((n) => (
            <li key={String(n._id)} className="py-2.5"><Link href={n.href || '/portal'} className="block text-[13.5px] hover:text-emerald-soft">
              <span className={n.readAt ? 'text-paper/70' : 'font-semibold'}>{!n.readAt && <span aria-label="new" className="mr-1.5 inline-block size-2 rounded-full bg-emerald align-middle" />}{n.title}</span>
              {n.body && <span className="block text-paper/55">{n.body}</span>}<span className="text-[12px] text-paper/35">{fmtDate(n.createdAt, true)}</span></Link></li>))}</ul>
            : <p className="text-[13.5px] text-paper/55">Nothing yet. You are told here when you get a task, a review or an award.</p>}
        </Card>
      </div>
    </>
  );
}
