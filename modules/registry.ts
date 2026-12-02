// =============================================================================
// FILE: modules/registry.ts — the one place where optional modules plug into the admin panel
// To remove a module: delete its folder under /modules, its route folders under /app,
// its line here and its permission group in lib/auth/permissions.ts.
// =============================================================================
import type { Permission } from '@/lib/auth/permissions';
import { ambassadorsNav } from './ambassadors/nav';
import { certificatesNav } from './certificates/nav';

export type ModuleNav = { title: string; items: { href: string; label: string; icon: string; perm?: Permission }[] };
export const MODULE_NAV: ModuleNav[] = [ambassadorsNav, certificatesNav];
