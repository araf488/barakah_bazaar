import { type AccountRole, isStaffRole, ROLE_LABELS } from '../roles';
import type { InvitationFilter } from './rules';

// The words of the staff pages. English only, like the rest of the portal.

const CUSTOMER_LABEL = 'Customer (no staff access)';

export const roleLabel = (role: AccountRole): string =>
  isStaffRole(role) ? ROLE_LABELS[role] : CUSTOMER_LABEL;

/** How an account is named in a sentence: by its email when it has no name. */
export const nameOf = ({ fullName, email }: { fullName: string | null; email: string }): string =>
  fullName ?? email;

export const STAFF_TABS_COPY = {
  label: 'Staff pages',
  staff: 'Staff',
  invitations: 'Invitations',
} as const;

export const STAFF_COPY = {
  title: 'Staff',
  count: { one: '{count} person', other: '{count} people' },
  invite: 'Invite someone',
  searchLabel: 'Search staff',
  searchHint: 'Name, email or phone number',
  filter: 'Filter by role',
  all: 'All',
  you: 'You',
  disabled: 'Disabled',
  empty: 'No staff match.',
  loadError: 'Staff could not be loaded just now.',
} as const;

export const MEMBER_COPY = {
  back: 'All staff',
  role: 'Role',
  twoStep: 'Two-step sign-in',
  twoStepOn: 'Set up',
  twoStepOff: 'Not set up',
  joined: 'Account made',
  emailHint:
    'Nobody has proved that this address is theirs, and sign-in may be refused until they confirm it.',
  /** Theirs to give, and not confirmed by a texted code. */
  noPhone: 'None given',
  self: 'This is your own account. You can change your name, phone and password on your own page. For the rest, ask another super admin.',
  selfLink: 'Open your account',
  loadError: 'This account could not be loaded just now.',
  madeStaff: '{name} is now staff, as {role}, and is signed out everywhere.',
  madeCustomer: '{name} is no longer staff, and is signed out everywhere.',
} as const;

export const ROLE_COPY = {
  heading: 'Change the role',
  intro: 'The role decides which pages they can open.',
  promoteHeading: 'Make this person staff',
  promoteIntro: 'They get into this portal with the same email and password.',
  label: 'New role',
  placeholder: 'Choose a role',
  opens: 'Can open: {pages}.',
  opensNothing: 'Cannot open this portal.',
  button: 'Change role',
  pending: 'Changing…',
  toStaff: 'Give {name} the role {role}?',
  toCustomer: 'Take away the staff access of {name}?',
  confirmButton: 'Yes, change it',
  keep: 'Keep the role as it is',
  signedOut: 'They are signed out everywhere and have to sign in again.',
  superAdmin: 'A super admin can open everything and change every other account.',
  unconfirmed:
    'Their email is not confirmed, so somebody else may have signed up with it. Check with the person first.',
  done: '{name} now has the role {role}.',
} as const;

export const SIGN_OUT_COPY = {
  heading: 'Sign out everywhere',
  intro: 'For a lost phone or laptop. The account stays enabled.',
  button: 'Sign them out',
  pending: 'Signing out…',
  confirm: {
    question: 'Sign {name} out on every device?',
    warning: 'Anything they have not saved is lost. They can sign in again straight away.',
    button: 'Yes, sign them out',
    keep: 'Leave them signed in',
  },
  done: '{name} is signed out everywhere.',
} as const;

export const TWO_STEP_COPY = {
  heading: 'Reset two-step sign-in',
  intro: 'For someone who has lost both their phone and their recovery codes.',
  button: 'Reset two-step sign-in',
  pending: 'Resetting…',
  confirm: {
    question: 'Reset two-step sign-in for {name}?',
    warning:
      'Until they set it up again, their password alone opens the account. Speak to them first, so you know that it is really them asking.',
    button: 'Yes, reset it',
    keep: 'Leave it on',
  },
  done: 'Two-step sign-in is reset for {name}, who is signed out everywhere.',
} as const;

export const DISABLE_STAFF_COPY = {
  heading: 'Disable this account',
  intro: 'For someone who has left. What they did stays in the records.',
  button: 'Disable account',
  pending: 'Disabling…',
  confirm: {
    question: 'Disable the account of {name}?',
    warning: 'They are signed out everywhere at once and cannot sign in until it is enabled again.',
    button: 'Yes, disable it',
    keep: 'Keep it enabled',
  },
  done: 'The account of {name} is disabled.',
} as const;

export const INVITATION_FILTER_LABELS: Readonly<Record<InvitationFilter, string>> = {
  open: 'Waiting or expired',
  accepted: 'Accepted',
  withdrawn: 'Withdrawn',
};

export const INVITATIONS_COPY = {
  title: 'Invitations',
  listHeading: 'Sent invitations',
  filter: 'Filter by what became of them',
  all: 'All',
  waiting: 'Waiting',
  expired: 'Expired',
  accepted: 'Accepted',
  withdrawn: 'Withdrawn',
  sentBy: 'Sent by {name} on {date}',
  sentAtSetUp: 'Opened when the shop was set up, on {date}',
  expiresOn: 'The link works until {date}',
  expiredOn: 'The link stopped working on {date}',
  acceptedOn: 'Accepted on {date}',
  withdrawnOn: 'Withdrawn on {date}',
  resend: 'Send a new link',
  resendNamed: 'Send a new link to {email}',
  resending: 'Sending…',
  resent: 'A new link is on its way to {email}. The old one no longer works.',
  withdraw: 'Withdraw',
  withdrawNamed: 'Withdraw the invitation for {email}',
  withdrawing: 'Withdrawing…',
  withdrawQuestion: 'Withdraw the invitation for {email}?',
  withdrawWarning: 'Nobody can join with its link after that.',
  withdrawConfirm: 'Yes, withdraw it',
  withdrawKeep: 'Keep it',
  withdrawnDone: 'The invitation for {email} is withdrawn.',
  empty: 'No invitations match.',
  emptyAll: 'Nobody has been invited yet.',
  loadError: 'The invitations could not be loaded just now.',
} as const;

export const INVITE_COPY = {
  heading: 'Invite someone',
  intro: 'They get a link to choose a password and make their own account.',
  existing: 'Someone who already has a customer account gets a role on their own page instead.',
  existingLink: 'Find them in Customers',
  email: 'Email',
  role: 'Role',
  submit: 'Send invitation',
  submitting: 'Sending…',
  emailed: 'An invitation is on its way to {email}.',
  notEmailed:
    'The invitation is saved, but the email could not be sent. Wait a few minutes, then press “Send a new link” beside it.',
} as const;

export const LINK_COPY = {
  heading: 'Link for {email}',
  what: 'Email is turned off, so nothing was sent: give them this link yourself. It is shown only now, works once, and stops working on {date}.',
  warning: 'Whoever opens it gets the role {role}, so send it to nobody else.',
  label: 'Invitation link',
  copy: 'Copy link',
  copied: 'Copied.',
  notCopied: 'It could not be copied. The link is selected: copy it by hand.',
} as const;

export const STAFF_FORM_ERRORS = {
  invalid: 'Something in the form is not right. Reload the page and try again.',
  email: 'Enter an email address, such as name@example.com.',
  role: 'Choose a role.',
} as const;
