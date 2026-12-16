import type { OrderStatus, PaymentMethod, PaymentStatus } from '../../checkout/api';

// The words of the staff order screens. English only, like the rest of the portal.

/** Status names as staff say them. */
export const STATUS_LABELS: Readonly<Record<OrderStatus, string>> = {
  PLACED: 'Placed',
  CONFIRMED: 'Confirmed',
  PICKING: 'Picking',
  DISPATCHED: 'Out for delivery',
  DELIVERED: 'Delivered',
  CANCELLED: 'Cancelled',
  REFUNDED: 'Refunded',
};

/** The button that moves an order to each status. */
export const MOVE_LABELS: Readonly<Record<OrderStatus, string>> = {
  PLACED: 'Mark placed',
  CONFIRMED: 'Confirm order',
  PICKING: 'Start picking',
  DISPATCHED: 'Mark out for delivery',
  DELIVERED: 'Mark delivered',
  CANCELLED: 'Cancel order',
  REFUNDED: 'Mark refunded',
};

/** What a final move does, asked before it is sent. */
export const MOVE_WARNINGS: Readonly<Partial<Record<OrderStatus, string>>> = {
  CANCELLED:
    'Cancelling returns the reserved stock and cannot be undone. A paid bKash order is refunded automatically.',
  REFUNDED:
    'Marking refunded closes the order. It does not send money: record the refund under Payment.',
};

export const PAYMENT_METHOD_LABELS: Readonly<Record<PaymentMethod, string>> = {
  CASH_ON_DELIVERY: 'Cash on delivery',
  BKASH: 'bKash',
};

export const PAYMENT_STATUS_LABELS: Readonly<Record<PaymentStatus, string>> = {
  PENDING: 'Awaiting payment',
  PAID: 'Paid',
  REFUNDED: 'Refunded',
  FAILED: 'Payment failed',
};

export const ORDER_FORM_ERRORS = {
  invalid: 'Something in the form is not right. Reload the page and try again.',
  noteLong: 'Keep the note to 500 characters.',
} as const;

export const ORDERS_COPY = {
  title: 'Orders',
  searchLabel: 'Search orders',
  searchHint: 'Order number, customer name or phone',
  searchSubmit: 'Search',
  clear: 'Clear',
  allStatuses: 'All',
  statusFilter: 'Filter by status',
  empty: 'No orders match.',
  emptyAll: 'No orders yet.',
  loadError: 'Orders could not be loaded just now.',
  retry: 'Try again',
  count: { one: '{count} order', other: '{count} orders' },
  placed: 'Placed {date}',
  previous: 'Previous page',
  next: 'Next page',
  pageOf: 'Page {page} of {pages}',
  columns: { order: 'Order', customer: 'Customer', total: 'Total', status: 'Status' },
} as const;

export const ORDER_DETAIL_COPY = {
  back: 'All orders',
  placed: 'Placed {date}',
  actions: 'Next step',
  noMoves: 'This order is closed. Nothing more can happen to it.',
  note: 'Note for the history (optional)',
  noteHint: 'Kept with this step. The customer sees notes on cancellations and refunds.',
  confirmTitle: 'Are you sure?',
  confirmKeep: 'Go back',
  unpaidBkash:
    'A bKash order is confirmed when its payment arrives. Wait for it, or ask the customer to switch to cash on delivery.',
  moved: 'Order updated.',
  items: 'Items',
  quantity: 'Qty {count}',
  subtotal: 'Subtotal',
  delivery: 'Delivery',
  discount: 'Discount',
  total: 'Total',
  deliverTo: 'Deliver to',
  call: 'Call {phone}',
  customerNote: 'Customer note',
  history: 'History',
  loadError: 'This order could not be loaded just now.',
} as const;
