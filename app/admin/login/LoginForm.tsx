
'use client';

import { useActionState, useState } from 'react';

import { login } from '../_actions/auth';
import type { ActionState } from '@/components/admin/ActionForm';

export default function LoginForm({
  token,
  trapName,
  timingName,
}: {
  token: string;
  trapName: string;
  timingName: string;
}) {
  const [state, action, pending] = useActionState<ActionState, FormData>(
    login,
    null,
  );

  const [showPassword, setShowPassword] = useState(false);

  const fieldClass = [
    'h-[50px] w-full rounded-none border border-[#414548]',
    'bg-[#171A1D] px-4 text-[13px] text-[#F0EEE9]',
    'outline-none placeholder:text-[#686E71]',
    'focus:border-[#B77B45] focus:ring-1 focus:ring-[#B77B45]/20',
    'disabled:cursor-not-allowed disabled:opacity-50',
  ].join(' ');

  const labelClass =
    'mb-2 block font-mono text-[10px] uppercase tracking-[0.14em] text-[#A6A9A8]';

  return (
    <form action={action} className="w-full space-y-6">

      <input
        type="hidden"
        name={timingName}
        value={token}
      />

      {/* Honeypot */}
      <div
        aria-hidden="true"
        style={{
          position: 'absolute',
          left: '-10000px',
          width: 1,
          height: 1,
          overflow: 'hidden',
        }}
      >
        <label>
          Website
          <input
            type="text"
            name={trapName}
            tabIndex={-1}
            autoComplete="off"
          />
        </label>
      </div>

      {/* Authentication error */}
      {state && !state.ok && (
        <div
          role="alert"
          className="border border-[#C56B62]/40 bg-[#C56B62]/10 px-4 py-3"
        >
          <p className="mb-1 font-mono text-[10px] uppercase tracking-wider text-[#E49A91]">
            Authentication failed
          </p>

          <p className="text-[12px] leading-5 text-[#D6A7A2]">
            {state.error}
          </p>
        </div>
      )}

      {/* Email */}
      <div>
        <label htmlFor="admin-email" className={labelClass}>
          Email address
        </label>

        <input
          id="admin-email"
          name="email"
          type="email"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          required
          placeholder="Enter your staff email"
          className={fieldClass}
        />
      </div>

      {/* Password */}
      <div>
        <label htmlFor="admin-password" className={labelClass}>
          Password
        </label>

        <div className="relative">
          <input
            id="admin-password"
            name="password"
            type={showPassword ? 'text' : 'password'}
            autoComplete="current-password"
            required
            placeholder="Enter your password"
            className={`${fieldClass} pr-16`}
          />

          <button
            type="button"
            onClick={() => setShowPassword((value) => !value)}
            aria-label={showPassword ? 'Hide password' : 'Show password'}
            aria-pressed={showPassword}
            className="absolute inset-y-0 right-0 px-4 font-mono text-[10px] uppercase tracking-wider text-[#B77B45] hover:text-[#E0B184] focus-visible:outline focus-visible:outline-1 focus-visible:outline-[#B77B45]"
          >
            {showPassword ? 'Hide' : 'Show'}
          </button>
        </div>
      </div>

      {/* Submit */}
      <button
        type="submit"
        disabled={pending}
        className="flex h-[52px] w-full items-center justify-between bg-[#B77B45] px-5 text-[#171A1D] transition-colors hover:bg-[#D09A68] disabled:cursor-not-allowed disabled:opacity-60"
      >
        <span className="font-mono text-[11px] font-bold uppercase tracking-[0.16em]">
          {pending ? 'Authenticating...' : 'Authenticate'}
        </span>

        <span aria-hidden="true" className="text-lg">
          {pending ? '···' : '→'}
        </span>
      </button>

      <p className="text-center text-[11px] leading-5 text-[#777D80]">
        Access is restricted to authorised CCP personnel.
      </p>
    </form>
  );
}
