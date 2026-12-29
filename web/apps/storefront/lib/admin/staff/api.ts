import { cache } from 'react';

import { type CallerContext, callApiExplained } from '../../auth/api';
import {
  type Customer,
  type CustomerDetail,
  getCustomer,
  userPath,
  USERS_PATH,
} from '../customers/api';
import type { Loaded } from '../orders/api';
import { readAsStaff } from '../read';
import { type AccountRole, isStaffRole, type StaffRole } from '../roles';
import type { Paged } from '../stock/api';
import { type InvitationFilter, INVITATIONS_PAGE_SIZE, STAFF_PAGE_SIZE } from './rules';

// The account routes for staff (src/modules/admin/admin-user.controller.ts) and the invitation
// routes (src/modules/admin/staff-invitation.controller.ts). Super admins only.

export type StaffMember = Customer & { role: StaffRole };
export type StaffMemberDetail = CustomerDetail & { role: StaffRole };

export interface StaffListQuery {
  page: number;
  role?: StaffRole | undefined;
  search?: string | undefined;
}

export type InvitationStatus = 'PENDING' | 'ACCEPTED' | 'REVOKED';

export interface Invitation {
  id: string;
  email: string;
  role: StaffRole;
  status: InvitationStatus;
  /** Past its deadline. Its status stays PENDING until somebody acts on it. */
  isExpired: boolean;
  expiresAt: string;
  /** Null for the one that opened the shop's first super admin account. */
  invitedByName: string | null;
  acceptedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
}

export interface InvitationListQuery {
  page: number;
  filter?: InvitationFilter | undefined;
}

/** What sending an invitation, or a new link for one, answers. */
export interface InvitationSent {
  invitation: Invitation;
  emailSent: boolean;
  /** The link's secret, only while email is turned off. */
  token: string | null;
}

interface InvitationPage {
  items: Invitation[];
  total: number;
  page: number;
  pageSize: number;
}

const INVITATIONS_API_PATH = '/admin/staff/invitations';
const STATUS_NOT_FOUND = 404;

const STATUS_OF: Readonly<Record<InvitationFilter, InvitationStatus>> = {
  open: 'PENDING',
  accepted: 'ACCEPTED',
  withdrawn: 'REVOKED',
};

const invitationPath = (id: string): string => `${INVITATIONS_API_PATH}/${encodeURIComponent(id)}`;

/** The newest staff accounts, narrowed. */
export const listStaff = cache(
  async (query: StaffListQuery): Promise<Loaded<Paged<StaffMember>>> => {
    const params = new URLSearchParams({
      group: 'staff',
      page: String(query.page),
      limit: String(STAFF_PAGE_SIZE),
    });
    if (query.role) {
      params.set('role', query.role);
    }
    if (query.search) {
      params.set('search', query.search);
    }
    return readAsStaff<Paged<StaffMember>>(`${USERS_PATH}?${params}`);
  },
);

const isStaffMember = (account: CustomerDetail): account is StaffMemberDetail =>
  isStaffRole(account.role);

/** One staff account. A customer's id is answered as no such account. */
export const getStaffMember = cache(async (id: string): Promise<Loaded<StaffMemberDetail>> => {
  const result = await getCustomer(id);
  if (!result.ok) {
    return result;
  }
  return isStaffMember(result.data)
    ? { ok: true, data: result.data }
    : { ok: false, status: STATUS_NOT_FOUND };
});

/** The newest invitations, narrowed, in the paged shape the other lists have. */
export const listInvitations = cache(
  async ({ page, filter }: InvitationListQuery): Promise<Loaded<Paged<Invitation>>> => {
    const params = new URLSearchParams({
      page: String(page),
      pageSize: String(INVITATIONS_PAGE_SIZE),
      ...(filter ? { status: STATUS_OF[filter] } : {}),
    });
    const result = await readAsStaff<InvitationPage>(`${INVITATIONS_API_PATH}?${params}`);
    if (!result.ok) {
      return result;
    }
    const { items, total, pageSize } = result.data;
    const totalPages = Math.ceil(total / pageSize);
    return {
      ok: true,
      data: {
        items,
        meta: {
          page,
          limit: pageSize,
          totalItems: total,
          totalPages,
          hasNextPage: page < totalPages,
        },
      },
    };
  },
);

export const staffApi = {
  changeRole: (caller: CallerContext, { id, role }: { id: string; role: AccountRole }) =>
    callApiExplained<Customer>('PATCH', `${userPath(id)}/role`, caller, { role }),
  signOut: (caller: CallerContext, { id }: { id: string }) =>
    callApiExplained<Customer>('POST', `${userPath(id)}/sign-out`, caller),
  resetTwoStep: (caller: CallerContext, { id }: { id: string }) =>
    callApiExplained<Customer>('POST', `${userPath(id)}/two-step/reset`, caller),
  invite: (caller: CallerContext, input: { email: string; role: StaffRole }) =>
    callApiExplained<InvitationSent>('POST', INVITATIONS_API_PATH, caller, input),
  resend: (caller: CallerContext, { id }: { id: string }) =>
    callApiExplained<InvitationSent>('POST', `${invitationPath(id)}/resend`, caller),
  withdraw: (caller: CallerContext, { id }: { id: string }) =>
    callApiExplained<Invitation>('DELETE', invitationPath(id), caller),
};
