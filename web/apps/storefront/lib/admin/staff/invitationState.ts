import type { StaffActionState } from '../staffCall';
import type { Invitation, InvitationSent } from './api';

/** A link to hand over by hand, because nothing was emailed. The only time it can be seen. */
export interface InvitationLink {
  invitation: Pick<Invitation, 'id' | 'email' | 'role' | 'expiresAt'>;
  token: string;
}

/**
 * What sending an invitation answers on screen: `done` when it was emailed, `link` when staff have
 * to hand it over.
 */
export type InvitationState =
  StaffActionState | { status: 'link'; at: number; link: InvitationLink };

export const linkOf = ({ invitation, token }: InvitationSent): InvitationLink | null =>
  token === null
    ? null
    : {
        invitation: {
          id: invitation.id,
          email: invitation.email,
          role: invitation.role,
          expiresAt: invitation.expiresAt,
        },
        token,
      };
