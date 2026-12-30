import { serverApiBaseUrl } from '../api/config';
import { getJson } from '../api/http';
import { PAYMENT_METHODS_PATH, type PaymentMethods } from './api';
import { isOnlineMethod } from './rules';

/** Changes only when the shop is redeployed with another provider; read again every five minutes. */
export const PAYMENT_METHODS_REVALIDATE_SECONDS = 300;

/**
 * Whether the shop takes online payment at all, for the footer and the home page. A failure reads
 * as no: they then promise cash on delivery alone, which is always true.
 */
export const fetchTakesOnlinePayment = async (): Promise<boolean> => {
  try {
    const { methods } = await getJson<PaymentMethods>(
      `${serverApiBaseUrl()}${PAYMENT_METHODS_PATH}`,
      { next: { revalidate: PAYMENT_METHODS_REVALIDATE_SECONDS } },
    );
    return methods.some(isOnlineMethod);
  } catch (error) {
    console.error('Payment methods unavailable; the shell names cash on delivery only', error);
    return false;
  }
};
