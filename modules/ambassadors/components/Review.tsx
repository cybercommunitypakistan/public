// =============================================================================
// FILE: modules/ambassadors/components/Review.tsx — the review form used in the admin panel and the portal
// =============================================================================
'use client';

import ActionForm, { SubmitButton, type ActionState } from '@/components/admin/ActionForm';
import { inputCls } from '@/components/admin/ui';

type Action = (p: ActionState, fd: FormData) => Promise<ActionState>;

export function ReviewBox({ action, kind, id, points, maxPoints = 100 }: { action: Action; kind: 'work' | 'activity' | 'proposal' | 'report'; id: string; points?: number; maxPoints?: number }) {
  const approve = kind === 'report' ? 'Mark as read' : kind === 'activity' ? 'Verify' : 'Approve';
  return (
    <ActionForm action={action} className="mt-3 border-t border-white/[0.07] pt-3">
      <input type="hidden" name="kind" value={kind} /><input type="hidden" name="id" value={id} />
      <div className="flex flex-wrap items-end gap-2">
        <label className="min-w-[220px] flex-1">
          <span className="sr-only">Feedback for the member</span>
          <input name="feedback" maxLength={1500} placeholder="Feedback (required when sending back or declining)" className={`${inputCls} !py-1.5 text-[13px]`} />
        </label>
        {kind === 'activity' && (
          <label className="flex items-center gap-1.5 text-[12.5px] text-paper/60">Points
            <input name="points" type="number" min={0} max={maxPoints} defaultValue={Math.min(points ?? 10, maxPoints)} className={`${inputCls} !w-[72px] !py-1.5 text-[13px]`} />
          </label>
        )}
        <SubmitButton name="decision" value="approved" className="!py-1.5 text-[13px]" pendingText="…">{approve}</SubmitButton>
        <SubmitButton name="decision" value="changes" variant="secondary" className="!py-1.5 text-[13px]" pendingText="…">Send back</SubmitButton>
        {kind !== 'report' && <SubmitButton name="decision" value="rejected" variant="danger" className="!py-1.5 text-[13px]" pendingText="…">{kind === 'proposal' ? 'Decline' : 'Reject'}</SubmitButton>}
      </div>
    </ActionForm>
  );
}
