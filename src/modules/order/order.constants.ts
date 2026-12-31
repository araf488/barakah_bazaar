import { OrderStatus } from '../../infra/prisma/prisma-client';

/** Order-module constants. Cross-cutting values live in app.constants.ts. */
export const OrderConstants = {
  RouteBase: 'orders',
  AdminRouteBase: 'admin/orders',
  /** Orders placed without an account. */
  GuestRouteBase: 'guest-orders',
  GuestQuoteRoute: 'quote',
  GuestSlotsRoute: 'delivery-slots',
  GuestFindRoute: 'find',
  OrderResourceName: 'Order',
  /** `reference_type` on an order's stock reservations, movements and holds. */
  HoldReferenceType: 'Order',
  OrderNumberPrefix: 'BB',
  MaxCustomerNoteLength: 500,
  MaxStaffNoteLength: 500,
  /** The longest address a mail server accepts. */
  MaxGuestEmailLength: 254,
  /** Longest text the staff order search accepts (an order number is 18 characters). */
  MaxSearchLength: 64,
  /**
   * How long stock is held for an order awaiting PREPAYMENT before the sweep gives it back.
   * Short, because the customer is sitting at a payment screen.
   */
  PrepaymentHoldMinutes: 30,
  /**
   * How long stock is held for a CASH ON DELIVERY order.
   *
   * Deliberately long. A COD order has no payment step — it is placed and then waits for
   * staff to confirm it, which can easily take a day. Applying the prepayment window here
   * would release stock for perfectly good orders after half an hour and then oversell it.
   * This is a backstop against an order nobody ever actions, not a payment timeout.
   */
  CodHoldHours: 168,
  /** Unit conversion for the COD hold window. */
  MillisecondsPerHour: 3_600_000,
  /**
   * Order event note when the customer moves an order paid online to cash on delivery. Owned
   * here, not by the payment module: the switch is an order write, and the payment module
   * already imports from this one, so importing back would make the two modules cyclic.
   */
  SwitchedToCodNote: 'Customer switched to cash on delivery.',
  /** Cash orders one phone number may have running before a guest can place another with it. */
  GuestMaxRunningCashOrders: 2,
  /** The largest cash order a guest may place, delivery included, in poysha. */
  GuestMaxCashOrderPoysha: 300_000n,
  /** Added to the history when staff confirm a guest's cash order, before any note of their own. */
  GuestCalledNote: 'Confirmed with the customer by phone.',
  /** How often the sweep looks for holds that have outlived their order. */
  SweepIntervalMinutes: 5,
  /** How many abandoned orders one sweep pass picks up, oldest hold first. */
  ExpiredHoldBatchSize: 100,
} as const;

/**
 * Which statuses may follow which.
 *
 * The whole point of modelling this: an order that jumps from PLACED to DELIVERED skipped
 * the dispatch that would have decremented stock, and nothing downstream would notice.
 * A status with no successors is terminal.
 */
export const ORDER_TRANSITIONS: Readonly<Record<OrderStatus, readonly OrderStatus[]>> = {
  [OrderStatus.PLACED]: [OrderStatus.CONFIRMED, OrderStatus.CANCELLED],
  [OrderStatus.CONFIRMED]: [OrderStatus.PICKING, OrderStatus.CANCELLED],
  [OrderStatus.PICKING]: [OrderStatus.DISPATCHED, OrderStatus.CANCELLED],
  // Once it is with a rider it can only complete or come back as a refund; cancelling would
  // leave stock already off the shelf unaccounted for.
  [OrderStatus.DISPATCHED]: [OrderStatus.DELIVERED, OrderStatus.REFUNDED],
  [OrderStatus.DELIVERED]: [OrderStatus.REFUNDED],
  [OrderStatus.CANCELLED]: [],
  [OrderStatus.REFUNDED]: [],
};

/** Statuses of an order that is still on its way to its customer. */
export const RUNNING_STATUSES: readonly OrderStatus[] = [
  OrderStatus.PLACED,
  OrderStatus.CONFIRMED,
  OrderStatus.PICKING,
  OrderStatus.DISPATCHED,
];

/** Statuses in which a customer may still cancel their own order themselves. */
export const CUSTOMER_CANCELLABLE: readonly OrderStatus[] = [
  OrderStatus.PLACED,
  OrderStatus.CONFIRMED,
];

export const OrderMessages = {
  /** The basket had nothing in it. */
  CartEmpty: 'Your basket is empty.',
  /** The address does not belong to the caller, or was deleted. */
  AddressUnavailable: 'That delivery address is no longer available.',
  /** Prices moved since the items were added and the customer has not confirmed. */
  PricesChanged:
    'Some prices have changed since you added these items. Review your basket and try again.',
  /**
   * Returned (409) when an item has run out at every hub, or somebody else took the last units
   * while this order was being placed. {0} = units available, {1} = item name.
   */
  InsufficientStockTemplate: 'Only {0} of "{1}" left in stock. Adjust your basket and try again.',
  /** Nowhere to fulfil the order from. */
  NoWarehouse: 'We cannot deliver to that address right now.',
  /** A slot id without its date, or a date without a slot. */
  SlotNeedsDate: 'Choose both a delivery slot and the date it falls on.',
  /**
   * A perishable in the basket cannot be delivered this far. Names the item, because the
   * customer's only useful action is to remove it — a generic refusal leaves them retrying
   * the same basket.
   */
  PerishableOutOfRangeTemplate:
    'We cannot deliver {0} to that address — it needs to stay cold over a shorter distance. Remove it to continue.',
  /** {0} = from, {1} = to. */
  IllegalTransitionTemplate: 'An order cannot go from {0} to {1}.',
  /**
   * Returned (409) when the order moved between the read and the swap, so the move the caller
   * asked for was never applied. Not the same as an illegal move: the move may be perfectly
   * legal from the order's new status.
   */
  OrderChangedConcurrently:
    'This order changed while you were working on it. Reload it and try again.',
  /**
   * Returned (409) to staff when an order cannot leave because too few of its units are in date.
   * {0} = units in date, {1} = item name.
   */
  NotEnoughInDateTemplate:
    'Only {0} of "{1}" at this hub are in date, too few for this order. Receive fresh stock, or cancel the order.',
  /**
   * The sweep cancelled an order nobody acted on. Stored on the order's history and matched against by
   * the cancellation email, so keep the wording.
   */
  AbandonedBySweep:
    'Cancelled automatically: the order was not confirmed in time and the stock was returned.',
  /**
   * Returned (409) by `PATCH /orders/:id/payment-method` when the order cannot move to cash
   * on delivery: not paid online, no longer PLACED, already paid, past its hold, or holding a
   * captured online charge.
   */
  CannotSwitchToCod: 'This order can no longer switch to cash on delivery.',
  /**
   * Returned (409) when staff try to move an order paid online PLACED → CONFIRMED before it is paid. The
   * payment confirms it; a hand-confirmed unpaid order could neither be paid nor switched, and a
   * late payment would only be refunded.
   */
  UnpaidOnlineOrderCannotBeConfirmed:
    'An order paid online is confirmed when its payment arrives. Wait for the payment, or have the customer switch it to cash on delivery.',
  /**
   * Returned (409) when staff pick or send out an order whose payment the provider warned about, and
   * nobody has approved it.
   */
  PaymentNeedsApproval:
    'This payment needs a check before the order goes any further. Approve the payment, or cancel the order to refund it.',
  /** Returned (409) when an order names an online method that is not switched on. */
  PaymentMethodUnavailable:
    'That payment method is not available right now. Choose cash on delivery.',
  /**
   * Returned (409) when an order is too small or too large for the online method it names.
   * {0} and {1} = the smallest and largest order it takes, in taka.
   */
  OnlineAmountOutOfRangeTemplate:
    'Online payment takes orders from {0} to {1} taka. Choose cash on delivery.',
  /** Returned (409) when staff confirm a guest's cash order without saying they called the customer. */
  GuestNeedsCall:
    'This order was placed without an account. Call the customer first, then confirm it.',
  /**
   * Returned (409) when a guest places a cash order and the phone number already has as many running
   * as it may. {0} = how many.
   */
  TooManyCashOrdersTemplate:
    'This phone number already has {0} cash orders on the way. Pay this one online, or wait until one arrives.',
  /** Returned (409) when a guest's cash order is too large. {0} = the most it may come to, in taka. */
  CashOrderTooLargeTemplate:
    'Without an account, cash orders can be up to {0} taka. Pay online, or sign in to order.',
  /** Returned (409) when something a guest wants to buy is no longer sold. */
  ItemGone: 'Something in your basket is no longer sold. Review your basket and try again.',
  /** Returned (404) for a wrong order number and a wrong phone number alike. */
  GuestOrderNotFound: 'No order matches that order number and phone number.',
  /** A customer tried to cancel an order that has already left. */
  TooLateToCancel:
    'This order has already been dispatched and can no longer be cancelled. Contact support.',
} as const;
