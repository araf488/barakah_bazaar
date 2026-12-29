import { startTransition, useActionState } from 'react';

import { fill } from '../../../lib/admin/plural';
import type { InvitationState } from '../../../lib/admin/staff/invitationState';
import { IDLE } from '../../../lib/admin/staffCall';
import { useAnnounce } from '../stock/NoticeArea';
import { useInvitationLinks } from './InvitationLinks';

type Deliver = (prev: InvitationState, form: FormData) => Promise<InvitationState>;

/**
 * Sending an invitation: says above the list that it was emailed, or shows the link to hand over.
 * `emailed` is the sentence for the first, with `{email}` in it.
 */
export const useDelivery = (
  deliver: Deliver,
  emailed: string,
  emailOf: (form: FormData) => string,
) => {
  const announce = useAnnounce();
  const { show } = useInvitationLinks();
  return useActionState<InvitationState, FormData>(async (prev, form) => {
    const next = await deliver(prev, form);
    // After an await this is outside the action's transition. Back inside, it shows together with
    // the refreshed list.
    startTransition(() => {
      if (next.status === 'done') {
        announce(fill(emailed, { email: emailOf(form) }));
      }
      if (next.status === 'link') {
        show(next.link);
      }
    });
    return next;
  }, IDLE);
};
