import type { OrderStatus } from '../../../lib/checkout/api';
import { ORDERS_COPY, STATUS_LABELS } from '../../../lib/admin/orders/copy';

/**
 * The admin's status colours, from the Figma admin's `STATUS_CFG`: grey while waiting, blue
 * once confirmed, purple while picked, amber on the road, green delivered, red called off.
 * The word always carries the meaning; the colour only helps a scan down the list.
 */
const TONE: Readonly<Record<OrderStatus, string>> = {
  PLACED: 'border-border bg-warm text-ink',
  CONFIRMED: 'border-blue-200 bg-blue-50 text-blue-800',
  PICKING: 'border-purple-200 bg-purple-50 text-purple-800',
  DISPATCHED: 'border-amber-200 bg-amber-50 text-amber-800',
  DELIVERED: 'border-green-200 bg-green-50 text-green-800',
  CANCELLED: 'border-red-200 bg-red-50 text-red-800',
  REFUNDED: 'border-border bg-white text-subtle',
};

const PILL =
  'inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap';

export function OrderStatusPill({ status }: { status: OrderStatus }) {
  return <span className={`${PILL} ${TONE[status]}`}>{STATUS_LABELS[status]}</span>;
}

/** Beside the status of a cash order placed without an account, until somebody has called. */
export function CallFirstPill() {
  return (
    <span className={`${PILL} border-amber-200 bg-amber-50 text-amber-900`}>
      {ORDERS_COPY.callFirst}
    </span>
  );
}

/** Beside the status of an order that is confirmed but may not be picked yet. */
export function PaymentHeldPill() {
  return (
    <span className={`${PILL} border-amber-200 bg-amber-50 text-amber-900`}>
      {ORDERS_COPY.paymentHeld}
    </span>
  );
}
