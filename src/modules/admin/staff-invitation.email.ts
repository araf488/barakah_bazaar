import { Language, UserRole } from '../../infra/prisma/prisma-client';
import { renderEmail } from '../notification/emails/email-renderer';
import { EmailMessage } from '../notification/ports/email-sender.port';

export interface StaffInvitationEmailInput {
  readonly to: string;
  readonly role: UserRole;
  /** Holds the raw token, so this email is the one place it may appear. Never log it. */
  readonly link: string;
  readonly validDays: number;
}

/** How each role reads in the staff portal (`lib/admin/roles.ts` in the storefront app). */
const ROLE_NAMES: Readonly<Record<UserRole, string>> = {
  [UserRole.SUPER_ADMIN]: 'Super admin',
  [UserRole.OPS]: 'Operations',
  [UserRole.WAREHOUSE]: 'Warehouse',
  [UserRole.MARKETING]: 'Marketing',
  [UserRole.SUPPORT]: 'Support',
  [UserRole.CUSTOMER]: 'Customer',
};

/** English only, like the portal it opens. The invitee has no account, so there is no name to greet. */
export const buildStaffInvitationEmail = (input: StaffInvitationEmailInput): EmailMessage =>
  renderEmail(
    { to: input.to, language: Language.EN, fullName: '' },
    {
      subject: 'You are invited to the Barakah Bazaar staff portal',
      preheader: 'Choose a password to create your staff account.',
      heading: ['Join the', 'team.'],
      blocks: [
        {
          kind: 'text',
          text: `You have been invited to work in the Barakah Bazaar staff portal. Your role is ${ROLE_NAMES[input.role]}.`,
        },
        {
          kind: 'button',
          label: 'Create my staff account',
          link: input.link,
          lead: 'Open this link to choose your password and create your account:',
        },
        { kind: 'note', text: `The invitation is valid for ${input.validDays} days.` },
        {
          kind: 'note',
          text: 'If you were not expecting this, ignore it and do not pass it on. The link works for anyone who has it.',
        },
      ],
    },
  );
