import type { Language } from './api';
import type { PasswordEmail } from './query';
import type { CustomerFilter } from './rules';

// The words of the customer pages. English only, like the rest of the portal.

export const FILTER_LABELS: Readonly<Record<CustomerFilter, string>> = {
  enabled: 'Enabled',
  disabled: 'Disabled',
};

export const LANGUAGE_LABELS: Readonly<Record<Language, string>> = {
  BN: 'Bangla',
  EN: 'English',
};

export const CUSTOMERS_COPY = {
  title: 'Customers',
  count: { one: '{count} customer', other: '{count} customers' },
  add: 'Add a customer',
  searchLabel: 'Search customers',
  searchHint: 'Name, email or confirmed phone number',
  filter: 'Filter by account state',
  all: 'All',
  noName: 'No name',
  joined: 'Joined {date}',
  disabled: 'Disabled',
  empty: 'No customers match.',
  emptyAll: 'No customers yet.',
  loadError: 'Customers could not be loaded just now.',
} as const;

export const CUSTOMER_COPY = {
  back: 'All customers',
  detailsHeading: 'Account',
  email: 'Email',
  emailHint: 'Sign-in may be refused until they confirm it.',
  phone: 'Phone',
  noPhone: 'None confirmed',
  joined: 'Joined',
  lastSeen: 'Last seen',
  notSeen: 'No recent sign-in',
  loadError: 'This customer could not be loaded just now.',
} as const;

/** What was done about the password of an account just made. */
export const PASSWORD_EMAIL_COPY: Readonly<Record<PasswordEmail, string>> = {
  sent: 'Account made. An email with a link to choose a password is on its way to the customer.',
  off: 'Account made, but no email was sent: email is turned off. The customer cannot sign in yet. Once email is on, they can use “Forgot password” to choose one.',
};

export const CUSTOMER_ORDERS_COPY = {
  heading: 'Latest orders',
  what: 'Up to the last 10, newest first.',
  empty: 'No orders yet.',
  loadError: 'The orders could not be loaded just now.',
  placed: 'Placed {date}',
} as const;

export const NEW_CUSTOMER_COPY = {
  title: 'Add a customer',
  intro:
    'For someone who orders by phone or in person. When email is on, they get a link to choose their own password.',
  fullName: 'Full name',
  email: 'Email',
  language: 'Language for messages',
  submit: 'Add customer',
  submitting: 'Adding…',
} as const;

export const CUSTOMER_FORM_ERRORS = {
  invalid: 'Something in the form is not right. Reload the page and try again.',
  name: 'Enter the customer’s name, up to 120 characters.',
  email: 'Enter an email address, such as name@example.com.',
} as const;

export const DISABLE_COPY = {
  heading: 'Disable this account',
  intro: 'For fraud or abuse. Orders already placed are not changed.',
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

export const ENABLE_COPY = {
  heading: 'Enable this account',
  intro: 'They can sign in again. Devices signed in before stay signed out.',
  button: 'Enable account',
  pending: 'Enabling…',
  done: 'The account of {name} is enabled.',
} as const;
