import type { PaymentMethod } from '../checkout/api';
import { type OrderPaymentChoice, paymentChoiceFor, type PaymentOffer } from '../payments/methods';
import { CASH_ON_DELIVERY } from '../payments/rules';

/** The largest cash order without an account, delivery included (`GuestMaxCashOrderPoysha`). */
export const GUEST_MAX_CASH_POYSHA = 300_000;

export interface GuestPaymentChoice extends OrderPaymentChoice {
  /** Cash is missing because the order is over what a guest may owe the rider. */
  cashTooLarge: boolean;
}

/**
 * What a guest may pay this total with. `methods` is empty when it is too large for cash and
 * online payment cannot take it either: that order needs an account.
 */
export const guestPaymentChoice = (
  offer: PaymentOffer,
  totalPoysha: number,
): GuestPaymentChoice => {
  const choice = paymentChoiceFor(offer, totalPoysha);
  const cashTooLarge = totalPoysha > GUEST_MAX_CASH_POYSHA;
  const methods: readonly PaymentMethod[] = cashTooLarge
    ? choice.methods.filter((method) => method !== CASH_ON_DELIVERY)
    : choice.methods;
  return { ...choice, methods, cashTooLarge };
};
