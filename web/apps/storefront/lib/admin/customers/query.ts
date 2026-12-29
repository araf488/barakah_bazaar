import type { CustomerListQuery } from './api';
import { CUSTOMER_FILTERS, CUSTOMER_SEARCH_MAX_LENGTH } from './rules';

/** The customer list's address: `/admin/customers?show=…&search=…&page=…`. */
export const CUSTOMERS_PATH = '/admin/customers';
export const NEW_CUSTOMER_PATH = `${CUSTOMERS_PATH}/new`;

export const customerPath = (id: string): string => `${CUSTOMERS_PATH}/${encodeURIComponent(id)}`;

type Params = Record<string, string | string[] | undefined>;

const first = (value: string | string[] | undefined): string =>
  (Array.isArray(value) ? value[0] : value)?.trim() ?? '';

/** The list's filters from its address; anything unreadable falls back to the default. */
export const parseCustomerQuery = (params: Params | undefined): CustomerListQuery => {
  const page = Number.parseInt(first(params?.page), 10);
  const filter = CUSTOMER_FILTERS.find((known) => known === first(params?.show));
  const search = first(params?.search).slice(0, CUSTOMER_SEARCH_MAX_LENGTH);
  return {
    page: Number.isInteger(page) && page > 1 ? page : 1,
    ...(filter ? { filter } : {}),
    ...(search ? { search } : {}),
  };
};

/** The list's address for a query; page 1 and empty filters are left out. */
export const customersHref = ({ page, filter, search }: CustomerListQuery): string => {
  const params = new URLSearchParams();
  if (filter) {
    params.set('show', filter);
  }
  if (search) {
    params.set('search', search);
  }
  if (page > 1) {
    params.set('page', String(page));
  }
  const text = params.toString();
  return text ? `${CUSTOMERS_PATH}?${text}` : CUSTOMERS_PATH;
};

/** What a new account's page says was done about its password email. */
export const PASSWORD_EMAILS = ['sent', 'off'] as const;
export type PasswordEmail = (typeof PASSWORD_EMAILS)[number];

/** A new customer's page, saying whether they were emailed. */
export const newCustomerHref = (id: string, isEmailed: boolean): string => {
  const email: PasswordEmail = isEmailed ? 'sent' : 'off';
  return `${customerPath(id)}?${new URLSearchParams({ email })}`;
};

export const parsePasswordEmail = (params: Params | undefined): PasswordEmail | undefined =>
  PASSWORD_EMAILS.find((known) => known === first(params?.email));
