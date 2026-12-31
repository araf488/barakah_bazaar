import { cache } from 'react';

import { visitorCaller } from '../guest/caller';
import { type OnlineAmountRange, paymentsApi } from './api';
import { CASH_ON_DELIVERY, isKnownMethod } from './rules';
import type { PaymentMethod } from '../checkout/api';

/** What the shop takes right now, before looking at any one order. */
export interface PaymentOffer {
  methods: readonly PaymentMethod[];
  /** The orders the online method takes; `null` when it has no limits, or there is none. */
  onlineRange: OnlineAmountRange | null;
  /** Set while paying online is a test that moves no real money. */
  testMode?: boolean;
}

/** What checkout offers when the API cannot say: cash, never a method that may refuse. */
const CASH_ONLY: PaymentOffer = { methods: [CASH_ON_DELIVERY], onlineRange: null };

/**
 * The payment methods checkout may offer, once per request. Without an answer it
 * falls back to cash on delivery alone: offering an online method when its provider is off would
 * place an order nobody can pay. A method these pages do not know yet is left out.
 */
export const getPaymentOffer = cache(async (): Promise<PaymentOffer> => {
  const result = await paymentsApi.methods(await visitorCaller());
  const methods = result.ok ? result.data.methods.filter(isKnownMethod) : [];
  if (!result.ok || methods.length === 0) {
    return CASH_ONLY;
  }
  return {
    methods,
    onlineRange: result.data.onlineAmountRange ?? null,
    ...(result.data.testMode ? { testMode: true } : {}),
  };
});

/** What one order may be paid with. */
export interface OrderPaymentChoice {
  methods: readonly PaymentMethod[];
  /** Set when an online method is on but this order is too small or too large for it. */
  outsideRange: OnlineAmountRange | null;
  /** Set while paying online is a test that moves no real money. */
  testMode?: boolean;
}

/** The offer for an order of this total: cash alone when it is outside what the provider takes. */
export const paymentChoiceFor = (
  { methods, onlineRange, testMode }: PaymentOffer,
  totalPoysha: number,
): OrderPaymentChoice => {
  const outside =
    onlineRange !== null &&
    (totalPoysha < onlineRange.minPoysha || totalPoysha > onlineRange.maxPoysha);
  return outside
    ? { methods: CASH_ONLY.methods, outsideRange: onlineRange }
    : { methods, outsideRange: null, ...(testMode ? { testMode } : {}) };
};
