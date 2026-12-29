import { type AccountRole, isStaffRole, sectionsFor, STAFF_ROLES } from '../roles';

export { STAFF_ADMIN_ROLES } from '../roles';

/** Staff accounts per page. */
export const STAFF_PAGE_SIZE = 20;

/** Invitations per page; the API takes at most 50 (`MaxInvitationPageSize`). */
export const INVITATIONS_PAGE_SIZE = 20;

/** Every role an account can be given: the staff ones, then giving staff access up. */
export const ACCOUNT_ROLES: readonly AccountRole[] = [...STAFF_ROLES, 'CUSTOMER'];

/** What the invitation list can be narrowed to, as the page's address says it. */
export const INVITATION_FILTERS = ['open', 'accepted', 'withdrawn'] as const;
export type InvitationFilter = (typeof INVITATION_FILTERS)[number];

/** The names of the pages a role can open, besides the overview everyone has. */
export const pagesFor = (role: AccountRole): string[] =>
  isStaffRole(role)
    ? sectionsFor(role)
        .filter((section) => section.roles)
        .map((section) => section.label)
    : [];
