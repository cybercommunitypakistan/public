// FILE: app/(site)/ambassadors/apply/page.tsx — route only; the page lives in the ambassador module
export const dynamic = 'force-dynamic'; // live open/closed state + a fresh signed form token on every load
export { default, metadata } from '@/modules/ambassadors/public/ApplyPage';
