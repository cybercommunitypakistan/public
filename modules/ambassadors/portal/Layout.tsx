// =============================================================================
// FILE: modules/ambassadors/portal/Layout.tsx — signed-in shell of the portal
// requireMe() is the gate: no session → sign-in; temporary password, missing
// profile or missing photo → /portal/welcome. Every page calls it again itself.
// =============================================================================
import { requireMe, scopedMemberIds } from '../access';
import { Activity, Member, Notification, Proposal, Report, TaskWork } from '../models';
import { photoUrl } from '../components/ui';
import PortalNav, { type NavGroup } from './Nav';

const I = {
  home: 'M4 13h6V4H4v9Zm0 7h6v-4H4v4Zm10 0h6v-9h-6v9Zm0-16v4h6V4h-6Z', org: 'M12 3v6m0 0H6v4m6-4h6v4M4 13h4v6H4v-6Zm6 0h4v6h-4v-6Zm6 0h4v6h-4v-6Z', task: 'M9 11l3 3 8-8M4 5h9M4 12h3M4 19h16',
  act: 'M13 3 4 14h7l-1 7 9-11h-7l1-7Z', report: 'M5 4h14v16H5V4Zm4 4h6M9 12h6M9 16h3', idea: 'M9 18h6M10 21h4M12 3a6 6 0 0 0-4 10.5c.7.7 1 1.5 1 2.5h6c0-1 .3-1.8 1-2.5A6 6 0 0 0 12 3Z',
  award: 'M12 15a6 6 0 1 0 0-12 6 6 0 0 0 0 12Zm-3-1-1 7 4-2 4 2-1-7', asset: 'M4 7h6l2 2h8v10H4V7Z', bell: 'M6 16V11a6 6 0 1 1 12 0v5l2 2H4l2-2Zm4 4h4', user: 'M20 21a8 8 0 1 0-16 0M12 13a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z',
  team: 'M16 19v-1a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v1M9 10a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm13 9v-1a4 4 0 0 0-3-3.9M16 4.1a3 3 0 0 1 0 5.8', review: 'M4 6h16M4 12h10M4 18h7m5-3 2 2 4-4',
};

export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  const me = await requireMe();
  const id = me.member._id;
  if (!me.member.lastSeenAt || Date.now() - me.member.lastSeenAt.getTime() > 10 * 60_000) await Member.updateOne({ _id: id }, { $set: { lastSeenAt: new Date() } });
  const [unread, todo] = await Promise.all([Notification.countDocuments({ member: id, readAt: null }), TaskWork.countDocuments({ member: id, status: { $in: ['todo', 'changes'] } })]);
  let queue = 0;
  if (me.caps.has('work.review') || me.caps.has('report.review') || me.caps.has('proposal.review')) {
    const [w, r, p] = await Promise.all([me.caps.has('work.review') ? scopedMemberIds('work.review') : [], me.caps.has('report.review') ? scopedMemberIds('report.review') : [], me.caps.has('proposal.review') ? scopedMemberIds('proposal.review') : []]);
    const [a, b, c, d] = await Promise.all([
      w.length ? TaskWork.countDocuments({ status: 'submitted', member: { $in: w } }) : 0, w.length ? Activity.countDocuments({ status: 'pending', member: { $in: w } }) : 0,
      me.caps.has('report.review') ? Report.countDocuments({ status: 'submitted', member: { $ne: id }, $or: [{ to: id }, { member: { $in: r } }] }) : 0, p.length ? Proposal.countDocuments({ status: 'submitted', member: { $in: p } }) : 0,
    ]);
    queue = a + b + c + d;
  }
  const groups: NavGroup[] = [
    { title: 'Me', items: [
      { href: '/portal', label: 'Dashboard', icon: I.home }, { href: '/portal/tasks', label: 'My tasks', icon: I.task, count: todo }, { href: '/portal/activities', label: 'Activities', icon: I.act },
      { href: '/portal/reports', label: 'Reports', icon: I.report }, { href: '/portal/proposals', label: 'Proposals', icon: I.idea }, { href: '/portal/achievements', label: 'Achievements', icon: I.award },
    ] },
    ...(me.isLeader ? [{ title: 'My team', items: [
      ...(me.caps.has('team.view') ? [{ href: '/portal/team', label: 'Team', icon: I.team }] : []),
      ...(me.caps.has('work.review') || me.caps.has('report.review') || me.caps.has('proposal.review') ? [{ href: '/portal/review', label: 'Review queue', icon: I.review, count: queue }] : []),
    ] }] : []),
    { title: 'Programme', items: [
      { href: '/portal/organization', label: 'My organisation', icon: I.org }, { href: '/portal/announcements', label: 'Announcements', icon: I.bell, count: unread }, { href: '/portal/assets', label: 'Assets', icon: I.asset },
      { href: '/portal/profile', label: 'Profile', icon: I.user },
    ] },
  ].filter((g) => g.items.length);
  return (
    <div className="min-h-screen">
      <PortalNav groups={groups} me={{ name: me.member.name, id: me.member.ambassadorId, title: me.title, photo: photoUrl(me.member) }} staff={me.user.permissions.includes('dashboard.view')} />
      <div className="min-w-0 lg:pl-[248px]"><main className="mx-auto max-w-[1180px] px-4 pb-16 pt-[72px] sm:px-6 lg:px-8 lg:pt-8">{children}</main></div>
    </div>
  );
}
