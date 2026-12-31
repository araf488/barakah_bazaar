/** Longest email address the API keeps (OrderConstants.MaxGuestEmailLength). */
export const MAX_GUEST_EMAIL_LENGTH = 254;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/;

/** Whether this can be an email address at all; the API has the last word. */
export const isEmail = (value: string): boolean =>
  value.length <= MAX_GUEST_EMAIL_LENGTH && EMAIL_PATTERN.test(value);
