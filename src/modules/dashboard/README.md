# Dashboard module

**Status:** live. Today, business and team.

What the staff portal's Overview page reads. One GET route per section under `/admin/dashboard`,
each with its own `@Roles`, computed live in Postgres. This module owns no tables and writes nothing.

## Routes

All `GET`, under `/admin/dashboard`. A failing section answers 503 on its own; the others still load.

| Route            | Roles                       | What it answers                                                                                 |
| ---------------- | --------------------------- | ----------------------------------------------------------------------------------------------- |
| `/today`         | SUPER_ADMIN, OPS, WAREHOUSE | today's delivery slots, and the orders to send, most urgent first                               |
| `/problems`      | SUPER_ADMIN, OPS, SUPPORT   | how many orders, payments and messages are stuck                                                |
| `/stock`         | SUPER_ADMIN, WAREHOUSE      | what has run out, is running low (5 where no level is set) or expires within 7 days             |
| `/reviews`       | SUPER_ADMIN, MARKETING      | how many reviews wait for a decision, and since when                                            |
| `/sales`         | SUPER_ADMIN, OPS, MARKETING | orders and sales over a range, by day, hour, area and payment method, against the period before |
| `/catalog`       | SUPER_ADMIN, MARKETING      | best sellers, categories, stock that is not selling, and ratings                                |
| `/promotions`    | SUPER_ADMIN, MARKETING      | codes running and ending soon, and what the used ones brought in and cost                       |
| `/customers`     | SUPER_ADMIN, MARKETING      | first-time against returning customers, and abandoned carts                                     |
| `/new-customers` | SUPER_ADMIN, SUPPORT        | the five newest accounts, without email or phone                                                |
| `/profit`        | SUPER_ADMIN                 | estimated gross profit on the orders delivered                                                  |
| `/staff`         | SUPER_ADMIN                 | who is active and what each did today, order speed over a range, sign-in security over 7 days   |
| `/staff/feed`    | SUPER_ADMIN                 | what staff did, newest first, a page at a time                                                  |

- **The queue** is overdue orders, then today's by slot, then those with no delivery date. Orders for
  a later day are not listed. It carries no customer name, phone or address.
- **Unpaid online orders** are not in the queue or a slot's `open` count: nobody can confirm them. They
  are counted once, under `unpaidOnline`, until they are paid or cancelled.
- **Orders whose payment waits for approval** are left out the same way, and counted under `heldPayments`.
- **SUPPORT gets no payment counts.** `unpaidOnline`, `heldPayments` and `stuckRefunds` are absent, not zero.
- **Already expired batches** are in `expiring`, marked `urgent`, along with those due within 3 days.
  Their units count as gone in `outOfStock`, `low` and `notSelling`, because the shop will not sell them:
  see "What can be sold" in the inventory README.
- **Sales** is the value of the orders placed, delivery included, less refunds, on the day the order
  was placed. It is not cash collected: an undelivered cash order is in it.
- **OPS gets no money.** Every field ending in `Poysha`, and `newCustomers`, is absent, not zero.
- **The cancellation rate** is a percent of the orders placed, unpaid online ones left out of both sides.
- `?range=` is `today`, `7d`, `30d` (the default) or `90d`; anything else answers 400.
- The totals are summed from the trend's own rows, so the headline and the chart cannot disagree.
- **Product and category sales** are order lines, before order discounts and partial refunds: neither is
  recorded per item. They add up to more than `/sales` whenever there was a discount.
- **Some figures ignore `range`.** `notSelling` is always the last 30 days. `abandonedCarts` is carts
  untouched for 1 to 7 days whose owner has not ordered since. `running` and `endingSoon` are now.
- **A returning customer** ordered in the range and also before it started. `repeatRate` is their share
  of everyone who ordered, and null, not zero, when nobody did. `ratings.average` is null likewise.
- **New customers** are counted once, under `/sales`. `/new-customers` lists names only.
- **Profit is an estimate, never accounts.** It goes by `delivered_at`, not the day of the order, so its
  revenue differs from `/sales`. Items less discount and refunds, minus the cost of the batches that
  dispatch drew on (`SALE` movements, `reference_type` `Order`). No delivery fee on either side, no
  spoiled stock, no running costs. An order refunded in full is out altogether, its cost included.
- **`coveragePercent` says how far to trust it.** A unit without a purchase cost adds revenue and no
  cost, so under 100 the profit is too high. 0 means no cost is known: show no figure at all.
- **Active now** is a live session used in the last 10 minutes. An open, visible dashboard refreshes
  itself every minute, so it counts someone who only has it on screen. `lastActiveAt` falls back on the
  last `auth.login` audit row, because old sessions are deleted, and is null for never.
- **Order speed** is the median wait of the steps staff took in the range: placed to confirmed, and
  confirmed to dispatched with picking in between. An order paid online confirms itself, so it has no first one.
- **A failed sign-in** is recorded against the account that was tried, not whoever tried it. An unknown
  address leaves no row.
- **The feed** merges the audit log, order events and stock movements that have a staff actor. A
  customer cancelling their own order is on the event too, and is left out. Its cursor is
  `(at, source, id)`: rows that share a millisecond are neither skipped nor repeated. The names of what
  it lists come from the admin module's `RecordNamesRepository`.
- **Payment and review decisions** are in the feed only from the release that began to audit them.
- **A new audit action needs a kind** in `ActivityKindByAction` (`team/team.constants.ts`), or the API
  does not compile, and a sentence in `ACTIVITY_LABELS` in the portal, or it shows its raw name.
- Thresholds are in `DashboardThresholds` and `TeamConstants`.

## A day is a Dhaka day

Every "today" and every bar of a chart is `Asia/Dhaka`, never UTC: an order placed at 01:00 on the
28th belongs to the 28th, though UTC still says the 27th.

- `period.ts` works out ranges, bucket keys and the previous period.
- `dhakaBucket` in `dashboard.sql.ts` puts rows into those same keys. Timestamps are `TIMESTAMP(3)`
  holding UTC, so it converts twice; a single `AT TIME ZONE 'Asia/Dhaka'` shifts the wrong way.
- `orders.delivery_date` is a `DATE`. Compare it with `dhakaToday(now)` from
  `src/common/time/dhaka-clock.ts`, never with an instant.

The previous period is the same stretch moved back by the length of the range, so today until 10:42
is compared with yesterday until 10:42.

## A counted order

`countedOrder()` is the one definition of a sale. Cancelled and refunded orders are out, a full staff
refund (which changes only `payment_status`) included, and so are unpaid online orders. Cash on
delivery counts from the moment it is placed. A partly refunded order still counts; subtract
`refundedPoysha()` from its total.

## Indexes

Migration `20261228120000_add_dashboard_indexes` adds the ones these reads need. The tables already
had indexes, but none led on the date being reported on.

Compare a status that an index leads on as its own type (`o.status = 'PLACED'::"OrderStatus"`), as
`today.repository.ts` does. `o.status::text = 'PLACED'` gives the same rows but cannot use the index:
at 50,000 orders `/problems` took over 300 ms that way, and takes under 30 this way.
