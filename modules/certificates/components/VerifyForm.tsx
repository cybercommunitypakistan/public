// FILE: modules/certificates/components/VerifyForm.tsx — public "check a certificate" box
'use client';

import { useActionState } from 'react';
import type { ActionState } from '@/components/admin/ActionForm';
import { lookupCertificate } from '../public';

export default function VerifyForm({ token, trapName, timingName, initial = '' }: { token: string; trapName: string; timingName: string; initial?: string }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(lookupCertificate, null);
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name={timingName} value={token} />
      <div aria-hidden="true" style={{ position: 'absolute', left: '-10000px', width: 1, height: 1, overflow: 'hidden' }}><label>Website<input type="text" name={trapName} tabIndex={-1} autoComplete="off" /></label></div>
      <label htmlFor="certId" className="block text-[13.5px] font-medium text-paper/85">Certificate ID</label>
      <div className="flex flex-col gap-3 sm:flex-row">
        <input id="certId" name="certId" defaultValue={initial} required maxLength={40} autoComplete="off" autoCapitalize="characters" spellCheck={false} placeholder="CCP-PA-26-K7Q2XM"
          aria-invalid={Boolean(state && !state.ok)} aria-describedby="certId-help"
          className="min-w-0 flex-1 rounded-xl border border-paper/15 bg-paper/[0.04] px-4 py-3.5 font-mono text-[16px] uppercase tracking-wide text-paper placeholder:text-paper/30 outline-none focus:border-emerald focus:ring-4 focus:ring-emerald/15 aria-[invalid=true]:border-rose" />
        <button disabled={pending} className="rounded-xl bg-emerald px-7 py-3.5 font-display text-sm font-black uppercase tracking-wide text-ink hover:bg-emerald-soft disabled:opacity-60">{pending ? 'Checking…' : 'Verify'}</button>
      </div>
      {state && !state.ok ? <p role="alert" className="text-[13.5px] font-medium text-rose">{state.error}</p>
        : <p id="certId-help" className="text-[13px] text-paper/50">The ID is printed on the certificate. You can also scan the QR code on it.</p>}
    </form>
  );
}
