import type { CallbackResult } from './hosted-checkout.service';
import { PaymentConstants, PaymentOutcome } from './payment.constants';
import { joinUrl } from './payment-url';

/** What a provider's return route answers: a redirect Nest turns into a `Location` header. */
export interface ResultRedirect {
  url: string;
  statusCode: number;
}

/** What the customer is told when nothing says which payment they came back from. */
export const UNKNOWN_PAYMENT: CallbackResult = {
  outcome: PaymentOutcome.Failed,
  orderNumber: null,
};

/**
 * The storefront result page for a payment. Every value goes through `searchParams`, never
 * concatenation, so nothing in it can add a parameter of its own.
 */
export const resultRedirect = (
  storefrontUrl: string,
  result: CallbackResult,
  statusCode: number,
): ResultRedirect => {
  const url = new URL(joinUrl(storefrontUrl, PaymentConstants.ResultPath));

  if (result.orderNumber !== null) {
    url.searchParams.set(PaymentConstants.ResultOrderParam, result.orderNumber);
  }
  url.searchParams.set(PaymentConstants.ResultOutcomeParam, result.outcome);

  return { url: url.toString(), statusCode };
};

/** The payment id a browser brought back, when it is one non-empty string of a sane length. */
export const returnedPaymentId = (value: unknown): string | undefined => {
  const valid =
    typeof value === 'string' &&
    value.length > 0 &&
    value.length <= PaymentConstants.MaxCallbackPaymentIdLength;

  return valid ? value : undefined;
};
