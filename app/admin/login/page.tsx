
import { redirect } from 'next/navigation';

import { getCurrentUser } from '@/lib/auth/session';
import {
  HONEYPOT_FIELD,
  TIMING_FIELD,
  issueFormToken,
} from '@/lib/security/guard';
import { hasDatabase } from '@/lib/db';

import LoginForm from './LoginForm';

export const metadata = {
  title: 'Staff Authentication',
};

export default async function LoginPage() {
  if (hasDatabase && (await getCurrentUser())) {
    redirect('/admin');
  }

  return (
    <main className="fixed inset-0 z-50 grid h-[100dvh] w-full grid-cols-1 overflow-hidden bg-[#111315] text-[#EAE8E2] lg:grid-cols-[1.15fr_0.85fr]">

      {/* LEFT: BRAND / INFORMATION */}
      <section className="relative flex min-h-0 flex-col justify-between overflow-hidden bg-[#171A1D] px-7 py-7 sm:px-12 sm:py-10 lg:px-16 lg:py-12">

        <header>
          <p className="font-mono text-[11px] font-medium uppercase tracking-[0.2em] text-[#EAE8E2]">
            CCP <span className="mx-2 text-[#B77B45]">/</span> ADMINISTRATION
          </p>
        </header>

        <div className="relative z-10 my-auto max-w-[620px] py-8">
          <p className="mb-6 font-mono text-[10px] uppercase tracking-[0.24em] text-[#B77B45]">
            Security Operations
          </p>

          <h1 className="font-display text-[clamp(3rem,7vw,6.5rem)] font-black uppercase leading-[0.91] tracking-[-0.075em] text-[#F0EEE9]">
            Control.
            <br />
            <span className="text-[#B77B45]">Protect.</span>
            <br />
            Advance.
          </h1>

          <p className="mt-8 max-w-[390px] text-sm leading-7 text-[#9B9D9D] sm:text-base">
            Central administration for CyberCommunity Pakistan.
            Manage operations, programmes, people and the systems
            that support our community.
          </p>
        </div>

        <div className="border-t border-[#36393B] pt-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="font-mono text-[9px] uppercase tracking-[0.2em] text-[#B77B45]">
                Restricted environment
              </p>
              <p className="mt-2 max-w-[330px] text-[11px] leading-5 text-[#777D80]">
                Authorised personnel only. Administrative activity
                is subject to access controls and audit logging.
              </p>
            </div>

            <span className="font-mono text-[10px] text-[#686E71]">
              CCP / 01
            </span>
          </div>
        </div>
      </section>

      {/* RIGHT: AUTHENTICATION */}
      <section className="relative flex min-h-0 flex-col justify-center overflow-hidden bg-[#202326] px-7 py-7 sm:px-12 lg:px-14 xl:px-20">

        <div className="mx-auto w-full max-w-[400px]">

          <div className="mb-10">
            <p className="font-mono text-[10px] uppercase tracking-[0.22em] text-[#B77B45]">
              Identity verification
            </p>

            <h2 className="mt-5 font-display text-4xl font-bold tracking-[-0.055em] text-[#F0EEE9] sm:text-5xl">
              Sign in
            </h2>

            <p className="mt-3 text-sm leading-6 text-[#969B9D]">
              Use your authorised staff credentials to continue.
            </p>
          </div>

          {hasDatabase ? (
            <LoginForm
              token={issueFormToken()}
              trapName={HONEYPOT_FIELD}
              timingName={TIMING_FIELD}
            />
          ) : (
            <div
              role="alert"
              className="border border-[#B77B45]/40 bg-[#B77B45]/10 p-4 text-sm leading-6 text-[#E6B98E]"
            >
              Database configuration is missing.
              MONGODB_URI is not set.
            </div>
          )}

          <div className="mt-10 border-t border-[#414548] pt-5">
            <p className="font-mono text-[9px] uppercase leading-6 tracking-[0.12em] text-[#777D80]">
              Protected staff access
              <span className="mx-2 text-[#B77B45]">/</span>
            
            </p>
          </div>
        </div>

        <div className="absolute bottom-5 right-7 hidden font-mono text-[9px] uppercase tracking-[0.16em] text-[#62686B] lg:block">
          CyberCommunity Pakistan
        </div>
      </section>
    </main>
  );
}
