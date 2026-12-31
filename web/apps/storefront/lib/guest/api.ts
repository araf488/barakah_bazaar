import { type CallerContext, callApiExplained } from '../auth/api';
import type {
  DeliveryQuote,
  Order,
  OrderStatus,
  PaymentMethod,
  QuotePlace,
  SlotOccurrence,
} from '../checkout/api';
import type { CheckoutStarted } from '../payments/api';
import type { GuestDetails } from './details';
import type { OrderProof } from './lastOrder';

// Server-side client for ordering without an account (src/modules/order/guest-order.controller.ts
// and the guest route of src/modules/payment/hosted-checkout.controller.ts). The basket lives in
// the shopper's own browser, so it travels with every call.

export interface GuestLineInput {
  variantId: string;
  quantity: number;
}

/** `GuestOrderDto`: no name and no street, because a number and a phone are easily come by. */
export interface GuestOrder extends Pick<
  Order,
  | 'orderNumber'
  | 'status'
  | 'paymentMethod'
  | 'paymentStatus'
  | 'paymentHeld'
  | 'district'
  | 'unit'
  | 'subtotalPoysha'
  | 'deliveryFeePoysha'
  | 'discountPoysha'
  | 'totalPoysha'
  | 'placedAt'
  | 'deliveredAt'
  | 'items'
  | 'refundOnItsWayPoysha'
> {
  events: { toStatus: OrderStatus; createdAt: string }[];
}

export interface GuestOrderInput extends GuestDetails {
  lines: GuestLineInput[];
  language: 'BN' | 'EN';
  paymentMethod: PaymentMethod;
  deliverySlotId?: string;
  deliveryDate?: string;
  customerNote?: string;
  /** What the page said the order comes to; the API refuses any other total. */
  seenTotalPoysha: number;
}

const GUEST_ORDERS_PATH = '/guest-orders';

const placeOf = ({ division, district, unit }: QuotePlace): QuotePlace => ({
  division,
  district,
  unit,
});

export const guestApi = {
  quote: (caller: CallerContext, lines: GuestLineInput[], place: QuotePlace) =>
    callApiExplained<DeliveryQuote>('POST', `${GUEST_ORDERS_PATH}/quote`, caller, {
      lines,
      ...placeOf(place),
    }),
  slots: (caller: CallerContext, lines: GuestLineInput[], place: QuotePlace) =>
    callApiExplained<SlotOccurrence[]>('POST', `${GUEST_ORDERS_PATH}/delivery-slots`, caller, {
      lines,
      ...placeOf(place),
    }),
  place: (caller: CallerContext, input: GuestOrderInput) =>
    callApiExplained<GuestOrder>('POST', GUEST_ORDERS_PATH, caller, input),
  find: (caller: CallerContext, proof: OrderProof) =>
    callApiExplained<GuestOrder>('POST', `${GUEST_ORDERS_PATH}/find`, caller, proof),
  pay: (caller: CallerContext, proof: OrderProof) =>
    callApiExplained<CheckoutStarted>('POST', `${GUEST_ORDERS_PATH}/payments`, caller, proof),
};
