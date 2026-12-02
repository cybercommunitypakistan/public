// FILE: modules/certificates/nav.ts — admin sidebar entries for this module
const p = (perm: 'certificates.view' | 'certificates.issue' | 'certificates.manage') => perm;
export const certificatesNav = {
  title: 'Certificates',
  items: [
    { href: '/admin/certificates', label: 'Issued certificates', icon: 'M12 15a6 6 0 1 0 0-12 6 6 0 0 0 0 12Zm-3-1-1 7 4-2 4 2-1-7', perm: p('certificates.view') },
    { href: '/admin/certificates/issue', label: 'Issue', icon: 'M12 5v14M5 12h14', perm: p('certificates.issue') },
    { href: '/admin/certificates/templates', label: 'Templates', icon: 'M4 5h16v14H4V5Zm0 5h16M9 10v9', perm: p('certificates.manage') },
  ],
};
