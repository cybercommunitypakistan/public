// FILE: modules/ambassadors/nav.ts — admin sidebar entries for this module
const p = (perm: 'amb.view' | 'amb.applications' | 'amb.members' | 'amb.structure' | 'amb.review' | 'amb.settings') => perm;
export const ambassadorsNav = {
  title: 'Ambassador programme',
  items: [
    { href: '/admin/ambassadors', label: 'Overview', icon: 'M4 13h6V4H4v9Zm0 7h6v-4H4v4Zm10 0h6v-9h-6v9Zm0-16v4h6V4h-6Z', perm: p('amb.view') },
    { href: '/admin/ambassadors/applications', label: 'Applications', icon: 'M5 4h14v16H5V4Zm4 4h6M9 12h6M9 16h3', perm: p('amb.applications') },
    { href: '/admin/ambassadors/members', label: 'Members', icon: 'M16 19v-1a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v1M9 10a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm13 9v-1a4 4 0 0 0-3-3.9M16 4.1a3 3 0 0 1 0 5.8', perm: p('amb.view') },
    { href: '/admin/ambassadors/structure', label: 'Structure', icon: 'M12 3v6m0 0H6v4m6-4h6v4M4 13h4v6H4v-6Zm6 0h4v6h-4v-6Zm6 0h4v6h-4v-6Z', perm: p('amb.view') },
    { href: '/admin/ambassadors/institutions', label: 'Institutions', icon: 'M3 21h18M5 21V10l7-5 7 5v11M9 21v-6h6v6M9 11h.01M15 11h.01', perm: p('amb.view') },
    { href: '/admin/ambassadors/designations', label: 'Designations', icon: 'M15 7a4 4 0 1 1-3.9 5H3v3h3v3h3v-3h2.1A4 4 0 0 1 15 7Zm1 3h.01', perm: p('amb.structure') },
    { href: '/admin/ambassadors/work', label: 'Tasks & reviews', icon: 'M9 11l3 3 8-8M4 5h9M4 12h3M4 19h16', perm: p('amb.review') },
    { href: '/admin/ambassadors/recognition', label: 'Awards & points', icon: 'M12 15a6 6 0 1 0 0-12 6 6 0 0 0 0 12Zm-3-1-1 7 4-2 4 2-1-7', perm: p('amb.review') },
    { href: '/admin/ambassadors/comms', label: 'Announcements & assets', icon: 'M4 10v4h3l5 4V6L7 10H4Zm12-1a4 4 0 0 1 0 6', perm: p('amb.review') },
    { href: '/admin/ambassadors/settings', label: 'Programme settings', icon: 'M4 6h16M4 12h16M4 18h10', perm: p('amb.settings') },
  ],
};
