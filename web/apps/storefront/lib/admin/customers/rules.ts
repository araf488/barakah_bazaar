import type { Language } from './api';

export { CUSTOMER_ROLES } from '../roles';

/** Customers per page. */
export const CUSTOMERS_PAGE_SIZE = 20;

/** Longest search the API accepts (`MaxUserSearchLength`). */
export const CUSTOMER_SEARCH_MAX_LENGTH = 120;

/** Longest email the API accepts (`EmailMaxLength`). */
export const EMAIL_MAX_LENGTH = 320;

/** The languages the shop writes to a customer in, its own default first. */
export const LANGUAGES: readonly Language[] = ['BN', 'EN'];

/** What the list can be narrowed to. */
export const CUSTOMER_FILTERS = ['enabled', 'disabled'] as const;
export type CustomerFilter = (typeof CUSTOMER_FILTERS)[number];
