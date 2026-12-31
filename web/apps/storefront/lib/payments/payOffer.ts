import type { Order } from '../checkout/api';
import { getPaymentOffer, paymentChoiceFor } from './methods';
import { awaitsOnlinePayment, cashPayableOnline, isOnlineMethod } from './rules';

/**
 * How the pay panel offers to pay an order online:
 * - `waiting`: an online order nobody has paid. The shop waits for the money.
 * - `insteadOfCash`: a cash order the shopper may pay online if they like. It goes ahead either way.
 */
export type PayOffer = 'waiting' | 'insteadOfCash';

/**
 * The offer to make for this order, or `null` for none. A cash order gets one only while an online
 * method is on and takes an order of this amount, so the button never leads to a refusal we could see coming.
 */
export const payOfferFor = async (
  order: Pick<Order, 'status' | 'paymentMethod' | 'paymentStatus' | 'totalPoysha'>,
): Promise<PayOffer | null> => {
  if (awaitsOnlinePayment(order)) {
    return 'waiting';
  }
  if (!cashPayableOnline(order)) {
    return null;
  }
  const { methods } = paymentChoiceFor(await getPaymentOffer(), order.totalPoysha);
  return methods.some(isOnlineMethod) ? 'insteadOfCash' : null;
};
