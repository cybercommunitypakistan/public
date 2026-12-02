// =============================================================================
// FILE: components/admin/ActionForm.tsx
// <form> bound to a server action that returns ActionState. Shows a status
// banner, field errors (via context) and disables the submit while pending.
//
// The action is called from onSubmit instead of <form action>: React clears
// every field after a form action finishes, which would throw away a long
// answer whenever the server answers "please fix this field". This way what
// the person typed stays exactly as it was until the save succeeds.
// =============================================================================
'use client';

import { createContext, useActionState, useContext, useEffect, useRef, useTransition, type ReactNode } from 'react';
import { useFormStatus } from 'react-dom';
import { useRouter } from 'next/navigation';
import { buttonCls, type BtnVariant } from './ui';

export type ActionState = { ok: boolean; message?: string; error?: string; fieldErrors?: Record<string, string>; redirect?: string } | null;
type Action = (prev: ActionState, fd: FormData) => Promise<ActionState>;

const Ctx = createContext<{ state: ActionState; pending: boolean; clicked: string } | null>(null);
export const useFieldError = (name: string) => useContext(Ctx)?.state?.fieldErrors?.[name];

export default function ActionForm({ action, children, className, resetOnSuccess = false }: { action: Action; children: ReactNode; className?: string; resetOnSuccess?: boolean }) {
  const [state, run] = useActionState<ActionState, FormData>(action, null);
  const [pending, start] = useTransition();
  const ref = useRef<HTMLFormElement>(null);
  const clicked = useRef('');
  const banner = useRef<HTMLDivElement>(null);
  const router = useRouter();
  useEffect(() => {
    if (!state) return;
    if (state.ok && state.redirect) router.push(state.redirect);
    else if (state.ok) { if (resetOnSuccess) ref.current?.reset(); router.refresh(); }   // show the saved data without a manual reload
    else {
      // take the person to the problem: first field with an error, otherwise the message
      const first = Object.keys(state.fieldErrors ?? {}).map((k) => ref.current?.elements.namedItem(k)).find((el): el is HTMLElement => el instanceof HTMLElement);
      if (first) first.focus(); else banner.current?.scrollIntoView({ block: 'nearest' });
    }
  }, [state, resetOnSuccess, router]);
  return (
    <Ctx.Provider value={{ state, pending, clicked: clicked.current }}>
      <form ref={ref} className={className}
        onSubmit={(e) => {
          e.preventDefault();
          if (pending) return;
          const submitter = (e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
          clicked.current = submitter?.value ?? '';
          const fd = new FormData(e.currentTarget, submitter);   // includes the name/value of the button that was pressed
          start(() => run(fd));
        }}>
        {state && (state.message || state.error) && (
          <div ref={banner} role={state.ok ? 'status' : 'alert'} className={`mb-5 flex items-start gap-3 whitespace-pre-line rounded-xl border px-4 py-3 text-[13.5px] ${state.ok ? 'border-emerald/30 bg-emerald/10 text-emerald-soft' : 'border-rose/30 bg-rose/10 text-rose'}`}>
            <span aria-hidden className="mt-0.5">{state.ok ? '✓' : '!'}</span>
            <span className="min-w-0 break-words">{state.ok ? state.message : state.error}</span>
          </div>
        )}
        {children}
      </form>
    </Ctx.Provider>
  );
}

export function SubmitButton({ children, variant = 'primary', className = '', pendingText = 'Saving…', name, value }: { children: ReactNode; variant?: BtnVariant; className?: string; pendingText?: string; name?: string; value?: string }) {
  const ctx = useContext(Ctx);
  const status = useFormStatus();                    // still works inside a plain <form action>
  const pending = ctx ? ctx.pending : status.pending;
  const mine = !ctx || !value || ctx.clicked === value; // with several buttons, only the pressed one shows the spinner
  return (
    <button type="submit" name={name} value={value} disabled={pending} className={buttonCls(variant, className)}>
      {pending && mine ? <><span className="size-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" />{pendingText}</> : children}
    </button>
  );
}

export function FieldError({ name }: { name: string }) {
  const e = useFieldError(name);
  return e ? <span className="mt-1 block text-[12px] text-rose">{e}</span> : null;
}
