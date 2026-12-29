import { cache } from 'react';

import { callApiExplained, type CallerContext } from '../../auth/api';
import type { OrderStatus } from '../../checkout/api';
import type { Loaded } from '../orders/api';
import { readAsStaff } from '../read';
import type { Paged } from '../stock/api';
import { type CustomerFilter, CUSTOMERS_PAGE_SIZE } from './rules';

// The account routes (src/modules/admin/admin-user.controller.ts), for customers only.

export type Language = 'BN' | 'EN';

export interface Customer {
  id: string;
  email: string;
  phone: string | null;
  fullName: string | null;
  role: string;
  isActive: boolean;
  createdAt: string;
}

export interface CustomerDetail extends Customer {
  /** Null when they have not signed in lately. */
  lastSeenAt: string | null;
  emailVerified: boolean;
  twoStepOn: boolean;
}

/** All that staff see of an order here. */
export interface CustomerOrder {
  orderNumber: string;
  status: OrderStatus;
  totalPoysha: number;
  placedAt: string;
}

export interface CustomerListQuery {
  page: number;
  filter?: CustomerFilter | undefined;
  search?: string | undefined;
}

export interface NewCustomer {
  email: string;
  fullName: string;
  preferredLanguage: Language;
}

export const USERS_PATH = '/admin/users';

export const userPath = (id: string): string => `${USERS_PATH}/${encodeURIComponent(id)}`;

/** The newest customers, narrowed. Staff are never among them, whoever asks. */
export const listCustomers = cache(
  async (query: CustomerListQuery): Promise<Loaded<Paged<Customer>>> => {
    const params = new URLSearchParams({
      group: 'customer',
      page: String(query.page),
      limit: String(CUSTOMERS_PAGE_SIZE),
    });
    if (query.filter) {
      params.set('isActive', String(query.filter === 'enabled'));
    }
    if (query.search) {
      params.set('search', query.search);
    }
    return readAsStaff<Paged<Customer>>(`${USERS_PATH}?${params}`);
  },
);

/** One account. A super admin's answer may be a staff member's: see `isCustomer`. */
export const getCustomer = cache(async (id: string): Promise<Loaded<CustomerDetail>> =>
  readAsStaff<CustomerDetail>(userPath(id)),
);

export const getCustomerOrders = cache(async (id: string): Promise<Loaded<CustomerOrder[]>> =>
  readAsStaff<CustomerOrder[]>(`${userPath(id)}/orders`),
);

export const isCustomer = (account: Pick<Customer, 'role'>): boolean => account.role === 'CUSTOMER';

export const staffCustomerApi = {
  create: (caller: CallerContext, customer: NewCustomer) =>
    callApiExplained<{ user: Customer; passwordSetupEmailQueued: boolean }>(
      'POST',
      USERS_PATH,
      caller,
      customer,
    ),
  setEnabled: (caller: CallerContext, id: string, enabled: boolean) =>
    callApiExplained<Customer>(
      'PATCH',
      `${userPath(id)}/${enabled ? 'enable' : 'disable'}`,
      caller,
    ),
};
