import type { Order, OrderStatus, PaymentMethod, PaymentStatus } from '../../checkout/api';
import { isOnlineMethod } from '../../payments/rules';

export { ORDER_ROLES } from '../roles';

/** Every status, in the order an order moves through them. */
export const ORDER_STATUSES: readonly OrderStatus[] = [
  'PLACED',
  'CONFIRMED',
  'PICKING',
  'DISPATCHED',
  'DELIVERED',
  'CANCELLED',
  'REFUNDED',
];

/** Mirrors `ORDER_TRANSITIONS` in the API (src/modules/order/order.constants.ts), which decides. */
export const ORDER_TRANSITIONS: Readonly<Record<OrderStatus, readonly OrderStatus[]>> = {
  PLACED: ['CONFIRMED', 'CANCELLED'],
  CONFIRMED: ['PICKING', 'CANCELLED'],
  PICKING: ['DISPATCHED', 'CANCELLED'],
  DISPATCHED: ['DELIVERED', 'REFUNDED'],
  DELIVERED: ['REFUNDED'],
  CANCELLED: [],
  REFUNDED: [],
};

/** Moves that end an order: each asks to be confirmed before it is sent. */
export const FINAL_MOVES: readonly OrderStatus[] = ['CANCELLED', 'REFUNDED'];

/** The cash-collectable statuses (`CASH_COLLECTABLE` in the payment service). */
const CASH_COLLECTABLE: readonly OrderStatus[] = ['DISPATCHED', 'DELIVERED'];

/** Orders per page in the staff list. */
export const ORDERS_PAGE_SIZE = 20;

/** Longest staff note the API keeps on a status change (`MaxStaffNoteLength`). */
export const STAFF_NOTE_MAX_LENGTH = 500;

/** Longest search the API accepts (`MaxSearchLength`). */
export const ORDER_SEARCH_MAX_LENGTH = 64;

/** The moves a payment waiting for approval stops (`MOVES_A_HOLD_STOPS` in the API). */
const STOPPED_BY_A_CHECK: readonly OrderStatus[] = ['PICKING', 'DISPATCHED'];

export type MoveBlock = 'unpaidOnline' | 'paymentHeld' | null;

/**
 * Why a legal move is still refused. Confirming an unpaid online order is: its payment confirms
 * it. So is picking or sending out an order whose payment nobody has approved yet; one can arrive for a
 * cash order that is already being packed.
 */
export const moveBlock = (
  order: Pick<Order, 'status' | 'paymentMethod' | 'paymentStatus' | 'paymentHeld'>,
  to: OrderStatus,
): MoveBlock => {
  if (order.paymentHeld && STOPPED_BY_A_CHECK.includes(to)) {
    return 'paymentHeld';
  }
  const confirmsUnpaidOnline =
    order.status === 'PLACED' &&
    to === 'CONFIRMED' &&
    isOnlineMethod(order.paymentMethod) &&
    order.paymentStatus !== 'PAID';
  return confirmsUnpaidOnline ? 'unpaidOnline' : null;
};

/**
 * Whether staff have to call the customer before they confirm this order: a cash order placed
 * without an account. Nobody has shown that its phone number is theirs, or that they want it.
 */
export const needsCustomerCall = (
  order: Pick<Order, 'status' | 'paymentMethod' | 'paymentStatus' | 'isGuest'>,
): boolean =>
  order.isGuest &&
  order.status === 'PLACED' &&
  order.paymentMethod === 'CASH_ON_DELIVERY' &&
  order.paymentStatus !== 'PAID';

/** Whether the rider's cash can be recorded against this order now. */
export const canCollectCash = (
  order: { status: OrderStatus; paymentMethod: PaymentMethod; paymentStatus: PaymentStatus },
  outstandingPoysha: number,
): boolean =>
  order.paymentMethod === 'CASH_ON_DELIVERY' &&
  CASH_COLLECTABLE.includes(order.status) &&
  outstandingPoysha > 0;

const POYSHA_PER_TAKA = 100;
const TAKA_AMOUNT = /^\d{1,7}(\.\d{1,2})?$/;

/**
 * Staff type taka; the API takes poysha. "1250" and "1250.5" are 125000 and 125050; anything
 * else (a sign, a comma, three decimals) is `null`, as is an empty field.
 */
export const takaToPoysha = (value: string): number | null => {
  const trimmed = value.trim();
  if (!TAKA_AMOUNT.test(trimmed)) {
    return null;
  }
  return Math.round(Number(trimmed) * POYSHA_PER_TAKA);
};

/** "1250.50" for an input's starting value. */
export const poyshaToTaka = (poysha: number): string => (poysha / POYSHA_PER_TAKA).toFixed(2);
