// =============================================================================
// FILE: modules/ambassadors/public/ApplyForm.tsx — the public application form (browser)
// Same questions as the Google Form it replaces. Answers are kept in this
// browser while typing (sessionStorage), so a refresh or a failed submit never
// loses a long answer. Two hidden traps catch bots; real checks are on the server.
// =============================================================================
'use client';

import { useActionState, useEffect, useRef } from 'react';
import type { ActionState } from '@/components/admin/ActionForm';
import { CYBER_LEVELS, DOMAINS, EDU_STATUSES } from '../config';
import { apply } from '../actions/public';

const input = 'w-full rounded-xl border border-paper/15 bg-paper/[0.04] px-4 py-3 text-[15px] text-paper placeholder:text-paper/35 outline-none focus:border-emerald focus:bg-paper/[0.07] focus:ring-4 focus:ring-emerald/15 aria-[invalid=true]:border-rose';
const KEY = 'ccp-amb-apply';

export default function ApplyForm({ token, trapName, timingName }: { token: string; trapName: string; timingName: string }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(apply, null);
  const form = useRef<HTMLFormElement>(null);
  const errs = state && !state.ok ? state.fieldErrors ?? {} : {};

  // restore a draft, and bring back what was typed after a server-side validation error
  useEffect(() => {
    if (state?.ok) { try { sessionStorage.removeItem(KEY); } catch { /* private mode */ } return; }
    try {
      const saved = JSON.parse(sessionStorage.getItem(KEY) ?? '{}') as Record<string, string>;
      for (const el of Array.from(form.current?.elements ?? []) as (HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement)[]) {
        if (!el.name || el.name === trapName || el.name === timingName || !(el.name in saved)) continue;
        if (el instanceof HTMLInputElement && (el.type === 'radio' || el.type === 'checkbox')) el.checked = el.type === 'radio' ? saved[el.name] === el.value : saved[el.name] === 'on';
        else el.value = saved[el.name];
      }
    } catch { /* nothing saved */ }
    const first = form.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
    if (first) { first.scrollIntoView({ block: 'center' }); first.focus({ preventScroll: true }); }
  }, [state, trapName, timingName]);
  const remember = () => {
    if (!form.current) return;
    const data: Record<string, string> = {};
    new FormData(form.current).forEach((v, k) => { if (k !== trapName && k !== timingName && typeof v === 'string') data[k] = v; });
    try { sessionStorage.setItem(KEY, JSON.stringify(data)); } catch { /* private mode */ }
  };

  if (state?.ok) {
    return (
      <div role="status" className="rounded-2xl border border-emerald/40 bg-emerald/10 p-7 sm:p-8">
        <div className="mb-4 grid size-12 place-items-center rounded-full bg-emerald text-ink"><svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="2.4"><path d="m5 12 5 5 9-10" /></svg></div>
        <p className="font-display text-2xl font-black uppercase tracking-tight">Application received</p>
        <p className="mt-2 text-paper/75">{state.message}</p>
      </div>
    );
  }
  const L = ({ name, label, hint, req = true, children }: { name: string; label: string; hint?: string; req?: boolean; children: React.ReactNode }) => (
    <label className="block">
      <span className="mb-2 block text-[13.5px] font-medium text-paper/85">{label}{req && <span className="ml-1 text-emerald" aria-hidden>*</span>}</span>
      {children}
      {hint && !errs[name] && <span className="mt-1.5 block text-[12.5px] text-paper/50">{hint}</span>}
      {errs[name] && <span className="mt-1.5 block text-[12.5px] font-medium text-rose">{errs[name]}</span>}
    </label>
  );
  const text = (name: string, extra: React.InputHTMLAttributes<HTMLInputElement> = {}) => <input name={name} required aria-invalid={Boolean(errs[name])} className={input} {...extra} />;
  const area = (name: string, rows = 4, req = true) => <textarea name={name} rows={rows} required={req} maxLength={3000} aria-invalid={Boolean(errs[name])} className={input} />;
  const select = (name: string, options: string[]) => <select name={name} required defaultValue="" aria-invalid={Boolean(errs[name])} className={input}><option value="" disabled>Choose…</option>{options.map((o) => <option key={o} className="bg-ink">{o}</option>)}</select>;
  const H = ({ n, children }: { n: number; children: React.ReactNode }) => <h2 className="border-t border-paper/10 pt-7 font-display text-xl font-black uppercase tracking-tight first:border-0 first:pt-0"><span className="mr-2 text-emerald">{n}.</span>{children}</h2>;

  return (
    <form ref={form} action={action} onChange={remember} noValidate className="space-y-6">
      <input type="hidden" name={timingName} value={token} />
      <div aria-hidden="true" style={{ position: 'absolute', left: '-10000px', width: 1, height: 1, overflow: 'hidden' }}><label>Website<input type="text" name={trapName} tabIndex={-1} autoComplete="off" /></label></div>

      <H n={1}>About you</H>
      <div className="grid gap-5 sm:grid-cols-2">
        <L name="name" label="Full name">{text('name', { maxLength: 80, autoComplete: 'name' })}</L>
        <L name="email" label="Email address" hint="We reply to this address.">{text('email', { type: 'email', maxLength: 254, autoComplete: 'email', inputMode: 'email' })}</L>
        <L name="phone" label="WhatsApp (with country code)">{text('phone', { type: 'tel', placeholder: '+92 300 1234567', autoComplete: 'tel', inputMode: 'tel', maxLength: 30 })}</L>
        <L name="linkedin" label="LinkedIn profile URL" req={false}>{text('linkedin', { required: false, placeholder: 'https://linkedin.com/in/…', inputMode: 'url', maxLength: 200 })}</L>
        <L name="country" label="Country">{text('country', { defaultValue: 'Pakistan', maxLength: 60, autoComplete: 'country-name' })}</L>
        <L name="city" label="City">{text('city', { maxLength: 80, autoComplete: 'address-level2' })}</L>
      </div>

      <H n={2}>Education and work</H>
      <div className="grid gap-5 sm:grid-cols-2">
        <L name="educationStatus" label="Education or professional status">{select('educationStatus', EDU_STATUSES)}</L>
        <L name="institution" label="Institution / organisation name">{text('institution', { maxLength: 160, autoComplete: 'organization' })}</L>
        <L name="fieldOfStudy" label="Current field of study or work">{text('fieldOfStudy', { maxLength: 120 })}</L>
        <L name="level" label="Which status describes your level in cybersecurity?">{select('level', CYBER_LEVELS)}</L>
        <L name="domain" label="Your primary domain">{select('domain', DOMAINS)}</L>
      </div>

      <H n={3}>Your story</H>
      <L name="contribution" label="What have you done so far to learn, contribute or help others?">{area('contribution')}</L>
      <L name="motivation" label="Why do you want to become a CCP Ambassador?">{area('motivation')}</L>
      <L name="plan30" label="If selected, how would you contribute to the community in your first 30 days?">{area('plan30')}</L>
      <L name="initiative" label="Tell us about a time you took initiative, helped someone or worked with a team">{area('initiative')}</L>
      <L name="otherCommunities" label="Are you an ambassador or member of any other community or company? If yes, write its name" req={false}>{text('otherCommunities', { required: false, maxLength: 300 })}</L>
      <L name="anythingElse" label="Anything else you want us to know?" req={false}>{area('anythingElse', 3, false)}</L>

      <H n={4}>SecureHer</H>
      <fieldset>
        <legend className="mb-2 text-[13.5px] font-medium text-paper/85">Do you also want to apply for CCP SecureHer, the women’s wing of CCP? <span className="text-paper/50">(for women only)</span></legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {[['no', 'No'], ['yes', 'Yes, I am a woman and want to join SecureHer too']].map(([v, l]) => (
            <label key={v} className="flex cursor-pointer items-center gap-3 rounded-xl border border-paper/10 px-4 py-3 text-[15px] hover:border-paper/30 has-[:checked]:border-emerald has-[:checked]:bg-emerald/10">
              <input type="radio" name="secureHer" value={v} defaultChecked={v === 'no'} className="size-4 accent-[var(--color-emerald)]" />{l}</label>))}
        </div>
      </fieldset>

      <div className="border-t border-paper/10 pt-6">
        <label className="flex cursor-pointer items-start gap-3 text-[14.5px] text-paper/80">
          <input type="checkbox" name="confirm" required aria-invalid={Boolean(errs.confirm)} className="mt-1 size-4 accent-[var(--color-emerald)]" />
          <span>I confirm that everything above is true, that this is a volunteer role, and that I will represent Cyber Community Pakistan responsibly and follow its code of conduct. <span className="text-emerald" aria-hidden>*</span></span>
        </label>
        {errs.confirm && <span className="mt-1.5 block text-[12.5px] font-medium text-rose">Please tick this box to continue.</span>}
      </div>

      {state && !state.ok && <p role="alert" className="rounded-xl border border-rose/40 bg-rose/10 px-4 py-3 text-sm text-paper">{state.error}</p>}
      <button disabled={pending} className="inline-flex w-full items-center justify-center gap-3 rounded-full bg-emerald px-7 py-4 font-display text-sm font-black uppercase tracking-wide text-ink hover:bg-emerald-soft disabled:opacity-60 sm:w-auto">
        {pending ? 'Sending…' : 'Send application'}
        <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2.4"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
      </button>
      <p className="text-[12.5px] text-paper/45">Your answers are used only to review your application. One application per person.</p>
    </form>
  );
}
