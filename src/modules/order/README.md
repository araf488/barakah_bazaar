# Order module

**Status:** implemented — Phase 1

Checkout, the order state machine, and the sweep that returns stock nobody claimed.

## Owned tables

- `orders`
- `order_items`
- `order_events` — append-only transition history

Stock holds live in `stock_reservations`, owned by the inventory module. This module creates
and settles them but never redefines them.

## Design notes

- **State machine.** `ORDER_TRANSITIONS` in `order.constants.ts` is the only definition of
  what may follow what: `PLACED → CONFIRMED → PICKING → DISPATCHED → DELIVERED`, with
  `CANCELLED` and `REFUNDED` as terminal branches. Transitions are validated, not assigned.
- **A held payment stops the order where it is.** An order whose payment the provider warned about is
  not picked, and one already being packed is not sent out, until staff approve the payment or cancel
  the order. See "A payment the provider
  warned about" in the payment README.
- **Checkout is one transaction.** The order, its lines, the stock holds, the mirrored
  `quantity_reserved` counters, the `RESERVED` movements, the opening event and the cart
  clear all commit together or not at all.
- **Stock is checked under a lock as the order is written.** Two customers after the last unit:
  one gets the order, the other a 409 naming the item. See "What can be sold" in the inventory
  README for what counts as stock.
- **Prices and addresses are snapshotted** onto the order at placement. A later catalog edit
  or a deleted address cannot rewrite what the customer agreed to.
- **Stock settles inside the transition**, never alongside it: `DISPATCHED` commits the held
  units, `CANCELLED` and `REFUNDED` give them back — the latter only when the order had not
  already dispatched, since those units are gone. A dispatch with too few units in date is refused
  with a 409 and rolled back whole; staff receive fresh stock or cancel.

## Ordering without an account

`GuestOrderController` (`/guest-orders`, public POSTs) lets a visitor order. A guest order is an ordinary `orders`
row with no `user_id`; everything after placement (picking, dispatch, payment, the sweep) is the same.

| Route                               | Answers                                                   |
| ----------------------------------- | --------------------------------------------------------- |
| `POST /guest-orders/quote`          | the total for the lines and address sent, nothing written |
| `POST /guest-orders/delivery-slots` | the times on offer for that address                       |
| `POST /guest-orders`                | places the order                                          |
| `POST /guest-orders/find`           | the order with this number and phone, or a 404            |
| `POST /guest-orders/payments`       | starts an online payment for it (payment module)          |

The shop's rules, with their limits in `OrderConstants` (`GuestMax…`):

1. Name, phone and address are required; the email is optional and nobody has confirmed it.
2. A cash order cannot be confirmed until staff say they called the number (`calledCustomer: true`), and so cannot
   be packed either. One paid online needs no call.
3. A phone number may have two cash orders under way at a time, each up to 3,000 taka with delivery. The count
   includes cash orders the same number placed from an account, and is taken under a lock on the phone.
4. Promo codes need an account.
5. The order number and the phone together show the order. The answer has no name, street, note or id, because
   both can be read off a parcel. A number that belongs to an account's order answers the same 404 as no order.

- **Lines come from the browser, prices never do.** `seenTotalPoysha` is the total the shopper saw; a different
  one answers 409 and writes nothing.
- **A second press of the button is the same order.** `requestKey` is stored as `guest_key`, which is unique: a
  repeat returns the order it already made.
- `find` has its own limit per phone number (`ORDER_LOOKUP_RATE_LIMIT`), since every view of the tracking page
  is one look-up.
- `find` leaves out events that start and end in one status, such as a payment arriving.

## How long stock stays held

The hold window depends on what the order is waiting for, which is not the same for every
payment method:

| Payment method                      | Hold       | Because                                                                                 |
| ----------------------------------- | ---------- | --------------------------------------------------------------------------------------- |
| `CASH_ON_DELIVERY`                  | 168 hours  | There is no payment step. The order waits on staff to confirm it, which can take a day. |
| `BKASH`, `SSLCOMMERZ` (paid online) | 30 minutes | The customer is sitting at a payment screen.                                            |

Applying the prepaid window to COD would release stock for perfectly good orders after half
an hour and then sell those units twice. The COD window is a backstop against an order nobody
ever actions, not a payment timeout.

A cash order may be paid online until the rider sets out. Its hold stays the cash one: starting a payment only
ever stretches a hold. The payment is recorded as an event that starts and ends in the order's status when the
order was already confirmed, so anything that measures time in a status must ignore such events.

## The reservation sweep

`ReservationSweeper` runs every five minutes on a plain interval and cancels orders whose
hold has outlived its window while the order is still `PLACED` or `CONFIRMED`. Without it, an
abandoned checkout holds its units for good — a hold is only released on cancel or dispatch,
so an order reaching neither silently removes stock from sale.

Three decisions worth keeping:

1. **It cancels the order rather than releasing the hold directly.** Cancellation already
   returns the stock, writes the movement and records the event. A second path that touched
   inventory would be a second place for stock and orders to drift apart.
2. **It only touches `PLACED` and `CONFIRMED`.** Once an order is `PICKING` or beyond, staff
   are working it and the hold is doing its job however long it has been.
3. **It uses `setInterval`, not BullMQ or a scheduler package.** The queue is optional and
   disabled by default, and returning abandoned stock has to work on a bare deployment with
   no Redis. Two instances sweeping at once is harmless: the transition refuses an order that
   has already moved, so the loser finds nothing to do.

The customer is told by SMS and email. The email knows a sweep cancelled the order by the note on the
`CANCELLED` event, so `AbandonedBySweep` keeps its wording.

A read failure returns `null` and the sweep does nothing — a failed query is not evidence
that a hold is dead.

## Conventions this module follows

The rules that apply to every module are in the repository README under **Conventions**; the
ones this module would get wrong if skipped:

1. Every public method on the controller, service and repository wraps its body in
   `try`/`catch` and logs with the error object first.
2. Services return `ServiceResponse<T>`; only the controller turns that into an HTTP status,
   via `unwrapOrThrow`.
3. Money is integer poysha (`BigInt`), converted to a number only in the mapper.
4. Unit tests for every layer this module touches.
5. RLS is enabled on every table here, in `prisma/rls/` — `orders` and `order_items` are
   owner-scoped for SELECT; `order_events` has no policy at all, so only the service role
   reaches it.
