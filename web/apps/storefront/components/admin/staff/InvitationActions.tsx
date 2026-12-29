'use client';

import { fill } from '../../../lib/admin/plural';
import { resendInvitationAction, withdrawInvitationAction } from '../../../lib/admin/staff/actions';
import { INVITATIONS_COPY } from '../../../lib/admin/staff/copy';
import type { StaffActionState } from '../../../lib/admin/staffCall';
import { ConfirmButton } from '../ConfirmAction';
import { QUIET_BUTTON } from '../fields';
import { StaffNotice } from '../StaffNotice';
import { useInvitationLinks } from './InvitationLinks';
import { useDelivery } from './useDelivery';

/** What can be done about an invitation nobody has accepted: a new link, or withdrawing it. */
export function InvitationActions({ id, email }: { id: string; email: string }) {
  const { drop } = useInvitationLinks();
  const [state, resend, pending] = useDelivery(
    resendInvitationAction,
    INVITATIONS_COPY.resent,
    () => email,
  );
  const withdraw = async (prev: StaffActionState, form: FormData): Promise<StaffActionState> => {
    const next = await withdrawInvitationAction(prev, form);
    if (next.status === 'done') {
      drop(id);
    }
    return next;
  };
  return (
    <div className="flex flex-wrap items-start gap-2">
      <form action={resend} className="min-w-0 space-y-3">
        <input type="hidden" name="id" value={id} />
        <button
          type="submit"
          disabled={pending}
          aria-label={fill(INVITATIONS_COPY.resendNamed, { email })}
          className={QUIET_BUTTON}
        >
          {pending ? INVITATIONS_COPY.resending : INVITATIONS_COPY.resend}
        </button>
        {state.status === 'error' ? <StaffNotice state={state} done="" /> : null}
      </form>
      <ConfirmButton
        button={INVITATIONS_COPY.withdraw}
        buttonLabel={fill(INVITATIONS_COPY.withdrawNamed, { email })}
        pending={INVITATIONS_COPY.withdrawing}
        confirm={{
          question: fill(INVITATIONS_COPY.withdrawQuestion, { email }),
          warning: INVITATIONS_COPY.withdrawWarning,
          button: INVITATIONS_COPY.withdrawConfirm,
          keep: INVITATIONS_COPY.withdrawKeep,
        }}
        done={fill(INVITATIONS_COPY.withdrawnDone, { email })}
        action={withdraw}
        fields={{ id }}
      />
    </div>
  );
}
