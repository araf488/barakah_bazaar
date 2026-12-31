import { BANGLADESH_MOBILE_PATTERN } from '../account/rules';
import { COOKIE_BASE, type CookieWriter } from '../auth/cookies';

/**
 * The order somebody without an account placed or looked up last. The two things that prove it is
 * theirs, kept httpOnly so that the tracking page and the way back from paying can show it.
 */
export const LAST_ORDER_COOKIE = 'bb_last_order';

/** Longer than any delivery takes. */
export const LAST_ORDER_MAX_AGE_SECONDS = 30 * 24 * 60 * 60;

/** Real ones are about 18 characters; the API takes up to 64. */
const ORDER_NUMBER_PATTERN = /^[A-Z0-9-]{1,40}$/;

const SEPARATOR = '|';

export interface OrderProof {
  orderNumber: string;
  phone: string;
}

/** An order number as printed, however it was typed, or `null` when it cannot be one. */
export const parseOrderNumber = (value: string): string | null => {
  const number = value.trim().toUpperCase();
  return ORDER_NUMBER_PATTERN.test(number) ? number : null;
};

export const parseLastOrder = (raw: string | undefined): OrderProof | null => {
  const [number = '', phone = '', ...rest] = (raw ?? '').split(SEPARATOR);
  const orderNumber = parseOrderNumber(number);
  return orderNumber && rest.length === 0 && BANGLADESH_MOBILE_PATTERN.test(phone)
    ? { orderNumber, phone }
    : null;
};

export const rememberOrder = (jar: CookieWriter, { orderNumber, phone }: OrderProof): void => {
  jar.set(LAST_ORDER_COOKIE, `${orderNumber}${SEPARATOR}${phone}`, {
    ...COOKIE_BASE,
    maxAge: LAST_ORDER_MAX_AGE_SECONDS,
  });
};
