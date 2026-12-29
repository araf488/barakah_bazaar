import { first, hrefOf, pageOf, type Params } from '../address';
import { customerPath } from '../customers/query';
import { CUSTOMER_SEARCH_MAX_LENGTH } from '../customers/rules';
import { STAFF_ROLES } from '../roles';
import type { InvitationListQuery, StaffListQuery } from './api';
import { INVITATION_FILTERS } from './rules';

/** The staff list's address: `/admin/staff?role=…&search=…&page=…`. */
export const STAFF_PATH = '/admin/staff';
/** The invitation list's address: `/admin/staff/invitations?show=…&page=…`. */
export const INVITATIONS_PATH = `${STAFF_PATH}/invitations`;

export const staffMemberPath = (id: string): string => `${STAFF_PATH}/${encodeURIComponent(id)}`;

/** The list's filters from its address; anything unreadable falls back to the default. */
export const parseStaffQuery = (params: Params | undefined): StaffListQuery => {
  const role = STAFF_ROLES.find((known) => known === first(params?.role));
  const search = first(params?.search).slice(0, CUSTOMER_SEARCH_MAX_LENGTH);
  return { page: pageOf(params), ...(role ? { role } : {}), ...(search ? { search } : {}) };
};

export const staffHref = ({ page, role, search }: StaffListQuery): string =>
  hrefOf(STAFF_PATH, page, { role, search });

export const parseInvitationQuery = (params: Params | undefined): InvitationListQuery => {
  const filter = INVITATION_FILTERS.find((known) => known === first(params?.show));
  return { page: pageOf(params), ...(filter ? { filter } : {}) };
};

export const invitationsHref = ({ page, filter }: InvitationListQuery): string =>
  hrefOf(INVITATIONS_PATH, page, { show: filter });

/** Marks the page someone's account moves to when it becomes staff, or stops being staff. */
const MOVED_PARAM = 'moved';
const MOVED = '1';

/** Their staff page, saying that they have just been given a staff role. */
export const madeStaffHref = (id: string): string =>
  hrefOf(staffMemberPath(id), 1, { [MOVED_PARAM]: MOVED });

/** Their customer page, saying that their staff access has just been taken away. */
export const madeCustomerHref = (id: string): string =>
  hrefOf(customerPath(id), 1, { [MOVED_PARAM]: MOVED });

export const hasJustMoved = (params: Params | undefined): boolean =>
  first(params?.[MOVED_PARAM]) === MOVED;
