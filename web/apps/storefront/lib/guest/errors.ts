import { type CheckoutErrorKey, checkoutErrorFor } from '../checkout/errors';

const BAD_REQUEST = 400;
const UNPROCESSABLE = 422;

/**
 * `checkoutErrorFor` for somebody without an account. They have no box to accept new prices in, so
 * they are asked to look at the new total, and a refused form means something in their details.
 */
export const guestErrorFor = (status: number, message: string | null): CheckoutErrorKey => {
  const error = checkoutErrorFor(status, message);
  if (error === 'pricesChanged') {
    return 'totalChanged';
  }
  return error === 'failed' && (status === BAD_REQUEST || status === UNPROCESSABLE)
    ? 'detailsRefused'
    : error;
};
