# Payment module

**Status:** cash on delivery is live. bKash Tokenized Checkout is **built but gated** behind
`PAYMENT_PROVIDER=bkash`; the default `noop` refuses every online payment. The bKash wire shapes
are unverified (ruling R7: developer.bka.sh was unreachable), so the sandbox run in
[The sandbox gate](#the-sandbox-gate) is mandatory before `bkash` is set anywhere real. The
payment provider chosen for launch is **SSLCommerz** (decided 2026-12-29). Its adapter, settings, return
route, IPN route, sweep and refunds are built and an order can name it (`SSLCOMMERZ`). The checkout
page's choice and the staff screens are not, so do not set `PAYMENT_PROVIDER=sslcommerz` outside a
test. See [The SSLCommerz adapter](#the-sslcommerz-adapter).

The record of money moving, in both directions.

## Owned tables

- `payment_transactions`

## Why this module exists

Before it, `orders.payment_status` was **never written**. Every order sat at `PENDING` forever,
including delivered COD orders whose cash was in a rider's pocket.

`orders.payment_status` is now a **summary** of this ledger, never a substitute for it. A status
column alone cannot say when cash was handed over, who took it, or which gateway reference to
quote in a dispute. Every write that changes the summary changes it in the same transaction as
the ledger row behind it (`PaymentRepository.settle`, `captureAttempt`, `completeRefund`):

- an order marked `PAID` with no row behind it is money nobody can trace;
- a captured row against an order still `PENDING` sends the customer a second demand for money
  they already handed over.

## The ledger: append-only, with a few exceptions

A failed attempt stays FAILED and a second attempt is a second row, so the history of a difficult
payment survives. These writes are the only exceptions, and each is conditional on the status it
starts from:

1. **A PENDING row reaches a terminal status exactly once.** A bKash CHARGE attempt moves
   PENDING → CAPTURED, FAILED or CANCELLED (`captureAttempt`, `captureMismatched`,
   `closeAttempt`). An automatic bKash REFUND claim moves PENDING → CAPTURED (`completeRefund`).
   Each is an `updateMany … where status = PENDING`, so a replayed or concurrent settle finds
   nothing to change and only the first one wins.
   **A closed attempt can still become CAPTURED**, from FAILED or CANCELLED, when the provider says
   it was paid after all: money that moved outweighs what we thought. CAPTURED is final.
2. **A PENDING automatic REFUND claim is deleted** when bKash _definitively_ refuses the refund,
   or when a SUPER_ADMIN resolves it as not refunded (`releaseRefundClaim`). That frees the
   charge for a later refund pass. Only a PENDING REFUND row is ever deleted; a CAPTURED row is
   never changed or removed.
3. **A PENDING REFUND the provider accepted** takes the provider's refund id (`acceptRefund`), and
   the reason if the provider then turns it down (`markRefundTurnedDown`). It stays PENDING.

What the columns mean on each kind of row:

| Row                            | `gateway_reference`                                             | `gateway_transaction_id`                                          |
| ------------------------------ | --------------------------------------------------------------- | ----------------------------------------------------------------- |
| bKash CHARGE (attempt)         | bKash's `paymentID`                                             | bKash's `trxID`, set at capture                                   |
| Automatic bKash REFUND (claim) | `'refund:' + <charge trxID>`                                    | bKash's `refundTrxID`; null while PENDING or when bKash gave none |
| Staff bKash REFUND             | bKash's `refundTrxID` (what the adapter returns as `reference`) | null                                                              |
| Cash CHARGE / REFUND           | null                                                            | null                                                              |

## Cash on delivery

A rider takes notes at a doorstep and someone records it afterwards. Modelling that as a charge
against a provider would invent a network round trip that never happens, so
`CASH_ON_DELIVERY` never touches `PaymentGateway`.

Recording cash is an explicit staff `POST /admin/payments/orders/:orderId/cash`, **not** a side
effect of marking an order `DELIVERED`: an order can be marked delivered by someone who never
handled the notes. Cash may only be recorded on a COD order that is `DISPATCHED` or `DELIVERED`.

### Paying a cash order online instead

A customer may pay a cash order online until the rider sets out (`CASH_PAYABLE_ONLINE`: `PLACED`, `CONFIRMED`,
`PICKING`). The order page and the order emails offer it while an online method is on and takes that amount.

- **Starting changes nothing.** The order becomes one paid online only in the transaction that captures the money
  (`payIfEligible`): method, `PAID` and, when it was `PLACED`, `CONFIRMED`. The rider then has nothing to collect.
- **A payment that fails or is left halfway leaves the cash order as it was.** No email goes out about it.
- **Money that arrives after the rider set out goes back by itself**, as does a second capture. The order stays a
  cash order, and the automatic refund returns the whole charge.
- Cash can only be recorded from `DISPATCHED` on, so an order that can still be paid online never has any.
- The customer gets the order confirmed email, or, when it was confirmed already, the payment received one.

### Partial amounts

| Situation                                | Ledger       | `orders.payment_status`                                           |
| ---------------------------------------- | ------------ | ----------------------------------------------------------------- |
| Part of the balance collected            | `CHARGE` row | stays `PENDING` — the balance must stay visible                   |
| Balance cleared (first or later payment) | `CHARGE` row | `PAID`                                                            |
| Part of the money returned               | `REFUND` row | stays `PAID` — the customer did pay, and most of it is still ours |
| Everything refundable returned           | `REFUND` row | `REFUNDED`                                                        |

Outstanding is `total − captured + refunded`, computed from the ledger.

## Online payments: one core, one adapter per provider

Everything but cash is paid on a provider's own page and shares one path. Only the adapter knows
which provider it talks to:

| Shared by every provider                                    | Belongs to one provider                                                       |
| ----------------------------------------------------------- | ----------------------------------------------------------------------------- |
| `HostedCheckoutService`: start, attempt cap, settle, refund | the adapter in `gateways/`                                                    |
| `HostedCheckoutController`: the methods list and the start  | its callback route and controller (`BkashController`, `SslcommerzController`) |
| `PaymentReconciliationSweeper`                              | its signature check, when it sends notifications                              |
| the ledger queries in `PaymentRepository`                   | its settings (`PAYMENT_*`)                                                    |

`hosted-payment.ts` is the one place that lists the online methods, each one's callback and
notification routes, amount range, order note and stored reasons, and which method each
`PAYMENT_PROVIDER` takes. Its tables are `Record`s, so a new `PaymentMethod` or provider does not
compile until it is added there. An attempt is filed under its
order's method, and a refund under its charge's.

A method's `mismatchReason` is stored on ledger rows **and matched on** by the capture query, so its
wording must never change. The API messages in `PaymentMessages` name no provider, and the storefront
matches fragments of them (`web/apps/storefront/lib/payments/errors.ts`), so the two change together.
The staff portal names no provider either, except where staff must open one's merchant portal. The
dashboard's sales split always lists cash and SSLCommerz, and bKash only in a period with orders paid by it.

The sections below describe the shared rules with bKash, the first provider built, as the example.
What SSLCommerz does differently is in [its own section](#the-sslcommerz-adapter).

## bKash Tokenized Checkout

The customer pays on bKash's own page. Four routes take part.

### `GET /payments/methods` — what checkout may offer (public)

`{ methods: [...] }`: `CASH_ON_DELIVERY` always, plus the one method `PAYMENT_PROVIDER` takes: `BKASH`
under `bkash`, `SSLCOMMERZ` under `sslcommerz`, none under `noop`. When that method has limits, as
SSLCommerz does, `onlineAmountRange: { minPoysha, maxPoysha }` says which orders it takes.
`testMode: true` is there only while `PAYMENT_API_URL` is the SSLCommerz sandbox, and checkout then
says that no real money moves.

`POST /orders` holds to the same list (`PaymentOptions` in the order module): a method that is not on,
or a total outside its range, answers 409 and writes nothing, since an order nobody can pay would
hold stock for nothing. An order placed before the provider was switched off can still move to cash
on delivery or lapse.

### `POST /guest-orders/payments` — start a payment (no account)

The same start for an order placed without an account, named by its number and phone instead of an id. A pair that
matches no guest order answers the same 404. The provider sends the shopper back to the same result page.

### `POST /orders/:id/payments` — start a payment (customer)

One route for every provider: the order's own method decides, and a cash order is paid by whichever is on. It names no provider, so nothing the
storefront calls changes with `PAYMENT_PROVIDER`.

The caller is first resolved with `AuthService.resolveActiveUserId`, like every other order route
(M-4), so a disabled user gets the same answer here as elsewhere. Owner-scoped: someone else's
order, or no order, answers 404 `'Order was not found.'`, the same words as the order routes. Refusals, in
this order:

1. a cash order that is `DISPATCHED` → 409 `PaymentMessages.RiderHasOrder`;
2. not `PLACED`, or for a cash order not in `CASH_PAYABLE_ONLINE` → 409 `OrderNotPayable`;
3. already `PAID` → 409 `AlreadyPaid`;
4. the stock hold cannot be read → 503 `Unavailable`; it has lapsed → 409 `PaymentWindowClosed`. Not asked of
   an order being packed, which the reservation sweep leaves alone;
5. `PAYMENT_PROVIDER` takes nothing online, or not by the order's method → 503 `OnlinePaymentUnavailable`;
6. the total is outside what the method takes → 409 `AmountNotTakenOnline`;
7. **attempt cap (M-10, R21)**: the order already opened `MaxAttemptsPerOrder` (5) bKash
   attempts within `AttemptCapWindowHours` (a rolling 24 hours on the **database clock**) →
   409 `TooManyAttempts`; the count cannot be read → 503 `Unavailable`. Counted before bKash is
   called, because every start costs a bKash create call.

Then bKash creates the checkout (a refusal or fault → 502 `GatewayUnavailable`), and one
transaction takes a per-order advisory lock, counts the attempts again (two starts that raced past
the early count cannot both be recorded: the loser → 409 `TooManyAttempts`), opens the PENDING
attempt row and pushes the order's live stock hold forward to
15 minutes from now (`AttemptWindowMinutes`; forwards only, never shortened). A repeated
`paymentID` → 502; a failed write → 503. The answer is only `{ redirectUrl, expiresInSeconds: 900 }`.

Never trusted from the client: the amount (always the order total), the callback URL (built from
`API_PUBLIC_BASE_URL` + `API_PREFIX`/`API_VERSION` + `PaymentConstants.BkashCallbackRoute`, the
same global prefix `main.ts` mounts (M-3), trailing slashes trimmed, R10), and the
payer reference (the order number, never a phone number).

### `GET /payments/bkash/callback` — where bKash sends the browser back (public)

Always a **302** to `APP_PUBLIC_BASE_URL/checkout/payment-result?order=<number>&outcome=<word>`,
never an error page, never a URL taken from the request. The logic is in
`HostedCheckoutService.handleCallback` (R13); the controller only validates the query, and
`payment-result.ts` builds the URL for every provider.

- The query string only chooses **which call** to make: `status=success` executes the payment,
  any other status queries it. The outcome always comes from bKash and the ledger.
- A missing or overlong `paymentID` (> 64 characters), or one we never issued, → `outcome=failed`
  with no order. An unknown id never reaches bKash, which is why a forged callback is harmless.
- An attempt that is already terminal answers from the ledger and never calls bKash, so a replay
  gets the same word.
- A fault after the attempt is found decides nothing → `outcome=pending`; the sweep settles it.
- A `pending` result re-reads the ledger once, so the loser of two simultaneous callbacks still
  reads `paid` when the winner captured.
- Words: `paid`, `failed`, `cancelled`, `pending`. A capture the order could not keep (settle
  result `refunded`) is shown as `failed`.
- **The refund runs after the redirect (M-8, R21).** A capture the order could not keep is decided
  and committed inside the request, but its refund (claim, bKash refund call, completion: up to
  about 45 s) is started detached, with its own catch, so the browser is never held on bKash
  refund calls. Claim-before-call (R9) still guarantees one refund, and a refund that never ran is
  still owed, so the next sweep finishes it.

**Throttle (R20).** The callback is in its own bucket, `ThrottleBuckets.PaymentCallback`
(`payment-callback`), at `PAYMENT_CALLBACK_RATE_LIMIT` per minute per IP (default 60), not the
10/min `auth-ip` bucket it used to share. SSLCommerz's two routes use the same bucket, each with its own count.
Many Bangladeshi mobile subscribers sit behind one
carrier NAT address, and a throttled callback is a payment never executed: a lost sale. Over the
limit it answers the standard JSON 429.

**Trust proxy (R20).** Every per-IP bucket keys on `req.ip`. Behind a load balancer that is the
balancer's address unless Express trusts the forwarding header, so `main.ts` calls
`applyTrustProxy` (`src/config/trust-proxy.ts`), which sets `trust proxy` to `TRUST_PROXY_HOPS`
**only when it is above 0** (default 0: off), before the web mount and `listen`. Set it to the
exact number of proxies in front of the API — never more than the real number of proxy hops: an
over-count lets a client spoof its IP past every per-IP limit.

### `PATCH /orders/:id/payment-method` — switch to cash on delivery (customer)

Owner-scoped, in the order module. Allowed only for a `PLACED`, unpaid online order whose hold is
live and that has no captured online charge; otherwise 409 `OrderMessages.CannotSwitchToCod`. A
failed read → 503. The swap is conditional on `PLACED` + not cash under the order row, so losing a
race to a capture, a cancel or a second switch is also 409. It moves the hold to 168 hours and
writes an event with `OrderConstants.SwitchedToCodNote`. It never touches a payment row: an
attempt still open that later completes pays the order after all, like any cash order paid online,
or is refunded once the rider has set out.

## Settling what bKash says (`HostedCheckoutService.settle`)

The single path an outcome takes, from the callback or the sweep. The callback passes
`detachRefund = true` (M-8); the sweep waits for its refunds.

Payment's own capture is the only way an online order reaches `CONFIRMED` while unpaid orders wait:
staff `PATCH /admin/orders/:id/status` from `PLACED` to `CONFIRMED` on an online order that is
not `PAID` answers 409 `OrderMessages.UnpaidOnlineOrderCannotBeConfirmed` (M-13, R21). Cash on delivery
orders are unaffected; staff may still cancel an unpaid online order.

| bKash outcome                                        | What happens                                                                                                                                                                                                                                                                                                                                               |
| ---------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `completed`, matching amount, `BDT` and order number | `captureAttempt`: attempt PENDING → CAPTURED with the trxID; then, under the order row lock, the order goes `PLACED` → `CONFIRMED` + `PAID` **only** if it is still `PLACED`, still bKash, and no other (non-mismatch) bKash charge is captured. The CONFIRMED SMS goes out. Otherwise the capture commits alone as **refund-due** and is refunded at once |
| `completed`, anything mismatched (R19)               | `captureMismatched`: captured at the amount **bKash reported**, `failure_reason` = the method's `mismatchReason`, logged at error, the order is never touched, and that amount is refunded at once. Money is never kept and never silently closed FAILED                                                                                                   |
| `failed`, `expired`                                  | attempt → FAILED with the reason                                                                                                                                                                                                                                                                                                                           |
| `cancelled`                                          | attempt → CANCELLED                                                                                                                                                                                                                                                                                                                                        |
| `pending`, `error`                                   | nothing is decided; the attempt stays PENDING                                                                                                                                                                                                                                                                                                              |

The adapter maps fail-safe (R7): `completed` only on `statusCode '0000'` + `transactionStatus
Completed` + a trxID, currency, invoice number and a parseable positive amount. An unknown status
word reads `pending`; a `Completed` reply missing any of those reads `error`.

## Automatic refunds

### Claim before call (R9)

`refundNow` never calls bKash without first inserting a PENDING REFUND row whose
`gateway_reference` is `'refund:' + <charge trxID>`. That reference is unique, so exactly one
pass on any replica (the inline refund, a sweep, another instance) can hold the claim; every
other caller gets `REFUND_CLAIMED` and does not call bKash. `claimRefund` also refuses an amount
that is ≤ 0 or larger than the charge.

### Definitive vs ambiguous (R12)

| bKash answer                                                                                                                               | Claim                                                                                                                                                                | Log                                                                   |
| ------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| `Completed` (a `refundTrxID` is optional)                                                                                                  | `completeRefund`: PENDING → CAPTURED with the refund trxID; order `payment_status` → `REFUNDED` when `markRefunded` and no other claim on the order is PENDING (M-9) | —                                                                     |
| Completed but the write failed                                                                                                             | **kept** PENDING — the money went back                                                                                                                               | error: `Online refund succeeded but could not be recorded`            |
| Positive refusal: an `errorCode`, a non-`'0000'` `statusCode`, a 4xx with a body, or `transactionStatus Failed`; or the request never left | **deleted** (`releaseRefundClaim`), so a later pass retries                                                                                                          | error: `Automatic online refund failed`                               |
| Anything else: a lost answer, a timeout, a 5xx, any other 2xx shape                                                                        | **kept** PENDING                                                                                                                                                     | error: `Online refund outcome unknown; claim left for reconciliation` |

A refund is definitive only on a positive refusal. Anything that might have moved money keeps the
claim, because releasing it could pay out twice.

### Telling the customer

`NotificationService.notifyRefunded(refundId)` emails the customer, and is called only where a REFUND
row has just become CAPTURED: `refundNow` when the provider finished at once, the sweep when an accepted
refund is done, a SUPER_ADMIN settling a claim as refunded, and a staff refund that is not pending, cash
included. Only the write that made the row CAPTURED tells, so nobody is told twice. It never throws.

### Refunds the provider only accepts

SSLCommerz takes a refund now and finishes it days later (`ok: true, pending: true`). Such a refund,
automatic or by staff, stays a PENDING row with the provider's refund id in `gateway_transaction_id`,
and the sweep asks about it once an hour (`RefundFollowUpMinutes`) through `queryRefund`:

| The provider says   | What happens                                                                                                                         |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| refunded            | `completeRefund`. The order becomes `REFUNDED` only now: when it is cancelled and owed nothing, or paid and holding nothing any more |
| still working on it | nothing                                                                                                                              |
| cancelled           | the reason goes on the row, logged at error. It is **not** asked for again by itself: a person settles it with the resolve route     |
| anything unreadable | nothing; asked again an hour later                                                                                                   |

A PENDING refund already counts as given back, so meanwhile neither staff nor the sweep can refund the
same money again. After 14 days (`RefundOverdueDays`) it is reported as stuck, and still asked about.

**What the customer is told.** `GET /orders/:id` carries `refundOnItsWayPoysha`: the PENDING online refunds
of the order, plus what the next sweep will start refunding (`comingBackQuery` in `owed.sql.ts`, built on the
owed rule below). It covers what `payment_status` cannot say: money that came in after the order was
cancelled, a staff refund on a delivered order, and online money on an order moved to cash. It is 0 when
nothing is coming back, and absent when it could not be read.

### What is owed (R8, R11)

```text
kept = order.total   if the order is CONFIRMED, PICKING, DISPATCHED, DELIVERED or REFUNDED,
                     paid online and payment_status = PAID;   else 0
owed = Σ CAPTURED online charges − Σ (CAPTURED + PENDING) online refunds − kept
```

PENDING claims are netted as already given back (R11): otherwise, while the newest charge's
refund is in flight, the next charge would look owed too. The candidate is the newest CAPTURED
bKash charge with a trxID and no `'refund:' + trxID` row of any status. The refund amount is
`min(owed, charge)` (R8), so a partial staff refund taken earlier is never paid out again. The sweep offers only charges
the configured provider took, and `refundNow` refuses any other: no provider can give back what
another one holds.
`markRefunded` = the order is `CANCELLED` and the amount ≥ owed.

**Two claims on one order (M-9).** `completeRefund` locks the order row and marks it `REFUNDED`
only when no **other** refund claim on the order is still PENDING: with two charges, the refund
that clears the owed sum must not report the order refunded while the other refund is unresolved.
The mark then falls to whichever claim completes last, which marks the order when it is
`CANCELLED` and owes nothing, whatever `markRefunded` it was claimed with. A staff resolve applies
the same rule (another PENDING claim → `orderRefunded: false`).

Note that an order in status `REFUNDED` with `payment_status = PAID` counts as _keeping_ its
money: the order status alone never refunds anything. Staff give that money back by hand.

### Cancelled paid orders are refunded automatically (R17)

A `CANCELLED` order keeps nothing. So when a customer cancels a `CONFIRMED` + `PAID` bKash order
(`CUSTOMER_CANCELLABLE` includes `CONFIRMED`), or staff cancel one at `CONFIRMED`/`PICKING`, the
next sweep refunds the whole charge and marks the order `REFUNDED`. Nobody presses refund. This
is deliberate (spec §1 decision 5: no money kept without an order) and is pinned by the e2e case
"refunds a paid order in full once the customer cancels it".

## A payment the provider warned about

A gateway may complete a payment with `risky: true`. SSLCommerz does so for `risk_level` 1; bKash gives no such
warning. The order is confirmed and paid as usual, so the money and the stock are settled, but the capture also
sets `orders.payment_held_at`. While that is set and the order is `CONFIRMED`, or `PICKING` when a cash order was paid
online while it was being packed:

- `PATCH /admin/orders/:id/status` to `PICKING` or `DISPATCHED` answers 409 `OrderMessages.PaymentNeedsApproval`;
- the order reads `paymentHeld: true`, `GET /admin/orders?paymentHeld=true` lists it, and the dashboard counts it
  under `heldPayments` instead of among the orders to send.

SUPER_ADMIN or OPS then either approves it with `POST /admin/payments/orders/:orderId/approval`, which clears the
column and writes a `payment.approved` audit row in one transaction, or cancels the order, which the sweep refunds
like any other. A second approval is a 409 `PaymentMessages.PaymentNotHeld`. Nothing releases a held order by itself.

The customer is told that we are checking the payment, not that the provider warned about it.

## Staff and the bKash money (R12b, R16)

Staff refund (`POST /admin/payments/orders/:orderId/refund`) and cash collection count only the
rows in the order's **current** payment method (R16):

- **refundable** = captured − refunded in that method, minus PENDING online refunds (those may
  already have paid out);
- **outstanding** (cash) = total − captured + refunded, in cash rows only.

So a bKash capture that came too late for a cash order belongs to the automatic refund
alone. It neither pays for the cash order (the rider's cash can still be recorded) nor can be
handed back as cash (a staff refund on that order sees nothing refundable → 409 `NothingToRefund`).

A staff refund on an online order asks the provider by the charge's transaction id, passing over a
charge the automatic refund has claimed. A charge taken by a provider that is not the configured one is
refused (502 `RefundProviderOff`). One SSLCommerz accepts answers 201 with `status: PENDING`, and leaves the
order `PAID` until the sweep finishes it. Any non-`ok` answer is a 502;
the staff path does not distinguish ambiguous from definitive, so a 502 after a timeout may still
have paid out. Check the provider's portal before trying again. Staff refunds take no claim, so they are
not serialised against an automatic refund of the same order: bKash's cumulative cap per trxID is
what bounds that (sandbox item 12).

### Who moved the money

Cash collection writes `payment.cash_collected` and a staff refund writes `payment.refunded` to
`admin_audit_log`, in the same transaction as the ledger row (`PaymentRepository.settle`). If the
audit row cannot be written, neither is the ledger row. For a bKash refund the audit row is the only
record of the person: `collected_by` is null, because nobody handed over notes. The automatic refunds
have no staff actor and are not audited. Money moved before these actions existed has no audit row,
and none is invented for it.

## Stuck refund claims: the resolve route (R18)

Three kinds of PENDING refund need a person: one with no refund id after 2 minutes, left by an
ambiguous answer or an unrecordable success; one the provider accepted and then turned down
(`failure_reason` says why); and one accepted 14 days ago that has not ended. `refund-claim.ts` holds the
rule. One the sweep is still following is none of these, and resolving it answers 409
`RefundClaimInProgress`: releasing it could pay the customer twice. The sweep reports these every pass and never touches them.

`GET /admin/payments?refundProgress=NEEDS_CHECK` lists them, the same ones the dashboard counts as
`stuckRefunds`; `?refundProgress=ON_ITS_WAY` lists the unfinished ones nobody has to act on. Every ledger row
carries its own `refundProgress`, null unless it is an unfinished online refund, and the portal offers the
settle form only on `NEEDS_CHECK`. A claim's `gatewayReference` is `refund:<charge transaction id>`, which
names the transaction to look up; the ledger DTO also shows every row's `gatewayTransactionId`.

**Runbook.**

1. Never release a stuck claim blindly, and never by hand-written SQL.
2. Look the charge's transaction id up in the provider's merchant portal and see whether a refund was made.
3. Resolve it as SUPER_ADMIN:
   `POST /admin/payments/refund-claims/:id/resolve` with
   `{ "outcome": "refunded", "refundTransactionId": "<the provider's refund id, optional>" }` or
   `{ "outcome": "not-refunded" }`.
   - `refunded` → `completeRefund`; the order becomes `REFUNDED` by the same rule the sweep uses.
   - `not-refunded` → `releaseRefundClaim`; the next sweep refunds the charge again.
   - Audited in `admin_audit_log` in the same transaction as the write.
   - 404 `Refund claim not found.` for anything that is not a bKash REFUND row; 409 when it is no
     longer PENDING or the refund trxID is already on another row; 400 for a trxID on
     `not-refunded`.

## The reconciliation sweeper (`PaymentReconciliationSweeper`)

Every 5 minutes, per instance, never rethrowing. **One pass at a time per instance (M-7):** a pass
can outlast the interval (50 queries, then 50 refunds), so a tick that finds the previous pass still
running logs a warn (`Payment reconciliation is still running; skipping this tick`) and skips; an
in-instance flag, reset in `finally`. Replicas can still overlap, which claims and conditional
writes keep safe. It **returns at once under `noop`**, so open
attempts and owed refunds freeze while the provider is `noop`. Never switch `PAYMENT_PROVIDER`
back to `noop` while attempts are open or refunds are owed. The same holds for changing from one
provider to another: every read below is limited to the configured provider's own method, so the
other one's rows wait until it is configured again.

1. **Pending attempts** older than 2 minutes, oldest first, 50 a pass. Each is _queried_ (never
   executed) and settled through `settle`. An attempt older than 24 hours is closed FAILED
   (the method's `abandonedReason`) **only** when bKash explicitly answers `pending` (R14). An `error`
   answer never closes anything; past 24 hours it is logged at error each time it is asked. An
   attempt left undecided is set aside for 10 minutes (`ReconcileRetryCooldownMinutes`), and the
   query over-fetches by the set-aside count so those cannot starve the batch (R15).
2. **Attempts closed in the last 24 hours**, for a provider with `paysAfterClosing` (SSLCommerz): asked
   again every 30 minutes, because the customer may have paid with another card after we closed the
   attempt. Only a paid answer changes anything. The IPN and the customer's return do the same, sooner.
3. **Refunds the provider accepted**, 50 a pass, each once an hour. See
   [above](#refunds-the-provider-only-accepts).
4. **Refunds owed**, 50 a pass, through `refundNow`. A charge whose refund did not complete is set
   aside for 30 minutes (`RefundRetryCooldownMinutes`), with the same over-fetch.
5. **Stuck work**: attempts bKash answered `completed` that are still PENDING after `settle` (the
   capture could not be written: a trxID already on another row, logged at error by
   `captureAttempt`, M-6) are logged at error with their ids (`Online attempts completed at the payment
provider are stuck pending and need a person to reconcile them`) and set aside like undecided attempts.
   The PENDING refunds that need a person are logged at error
   (`Online refund claims are stuck pending and need a person to reconcile them`) with their ids.
   Only reported, never released.

The set-asides are in memory: a restart only means an early retry, never a duplicate, because
every write is conditional or claim-guarded.

**Runbook: an attempt bKash cannot be read for after 24 hours** (`The payment provider could not say how
an old attempt ended`). bKash may have completed a payment whose reply we cannot parse (shape drift, R-a):
the customer is charged and nothing settles. Look the `paymentID` up in the bKash portal. If it was
paid, fix the field mapping in `gateways/bkash.api.ts`; the next sweep then settles and, since the
hold has lapsed, refunds it.

## The sandbox gate

Nothing bKash-side has been run. Before `PAYMENT_PROVIDER=bkash` goes anywhere real, run the
sandbox steps and checklist in `.superpowers/sdd/2026-10-17-bkash-payment/acceptance.md` §4 and
apply the `gateway_transaction_id` migration. The checklist must settle, among others:

1. every `BkashApi` path and field name, and the `transactionStatus` words;
2. the refund success body (`statusCode`, `refundTrxID`, `Completed`);
3. the invalid-token shape, double execute, callback `status` values, amount format;
4. **merchant refund permission** is enabled on the merchant account — without it every refund
   is a definitive refusal, retried every 30 minutes forever;
5. **bKash's cumulative refund cap per trxID** — every "bounded by bKash" argument above rests on
   bKash rejecting a refund larger than the trx amount minus earlier refunds;
6. **whether `statusCode` can arrive as a number** rather than the string `"0000"` — a numeric
   success reads `error` on execute/query and, on a refund, as a definitive refusal that releases
   a claim for money that may have gone back.

`PAYMENT_API_URL` includes the version segment, e.g. `https://tokenized.sandbox.bka.sh/v1.2.0-beta`.
In staging and production with `PAYMENT_PROVIDER=bkash` it must begin with `https://` (M-5): the
token grant sends the app secret and the merchant password to it.

## The SSLCommerz adapter

`SslcommerzPaymentGateway` (`gateways/sslcommerz-payment.gateway.ts`), with every wire name in
`gateways/sslcommerz.api.ts`. Where it differs from bKash:

- **The attempt id is ours.** SSLCommerz gives none, so the adapter makes `tran_id`: the order number,
  then ten random hex characters, 30 characters at most.
- **A payment is proved in two calls.** The transaction query by `tran_id` finds the paid try, and the
  validation call by its `val_id` proves it. The amount, currency and order number are read from the
  validation answer alone. The browser and the IPN only say which payment to ask about. `executeCheckout` and `queryCheckout` ask the same thing, because the money moved on
  SSLCommerz's page and there is nothing left to capture.
- **Several tries can share one `tran_id`.** One paid try settles it. More than one is logged at error
  for a person, because the ledger can hold only one of them. With none paid, the attempt ends only
  when every try has ended in a word we know; anything else reads `pending`.
- **An accepted refund is not a finished one.** It answers `ok: true, pending: true` with
  `refund_ref_id` as the reference, which `queryRefund` asks about later. Only an answer that names the
  same `refund_ref_id` and says `refunded`, `processing` or `cancelled` counts; anything else decides
  nothing.
- **The credentials travel in the query string** of every call but the first. No URL is logged,
  redirects are refused, and an answer that repeats anything we sent is not quoted.
- **Only what SSLCommerz makes mandatory about the customer is sent**: name, phone, address, city, post
  code and email. The basket is not: every order is a "Grocery order". `PAYMENT_FALLBACK_EMAIL`
  stands in for a customer with no email, or with one over 50 characters.
- Payments run from 10 to 500,000 taka; anything outside is refused without a call.

### `POST /payments/sslcommerz/callback` — where SSLCommerz sends the browser back (public)

SSLCommerz sends the browser back with a form **POST**, to one address for success, failure and
cancellation. Only `tran_id` is read from the form. The answer is always a **303**, so the browser
follows it with a GET and never posts the form again; the rest is the bKash callback's rules, with one
difference: an attempt already closed is asked about again, and reads `pending` when SSLCommerz cannot
say, so that nobody pays twice. The
form is read as `unknown`, not a DTO: the global validation refuses fields it does not know, and
SSLCommerz posts some thirty.

### `POST /payments/sslcommerz/ipn` — SSLCommerz's own server reports a payment (public)

Finds a payment whose customer never came back, minutes before the sweep would. The address goes out
with every checkout as `ipn_url`. In order:

1. the signature: `verify_sign` is the MD5 of the fields named in `verify_key`, in name order, together
   with the MD5 of the store password. Checked by the adapter (`paymentIdFromNotification`) and
   tested against a real signed sample of SSLCommerz's. Wrong or missing → 400, and nothing is looked
   up. `tran_id` must be among the signed fields: the sender writes that list and nothing in the
   signed text is escaped, so otherwise a customer could reuse the signature on their own receipt to
   name another payment;
2. an attempt we never started, or one already paid → 200, nothing changes. One closed as failed or
   cancelled is asked about like an open one;
3. SSLCommerz is asked. **Only a paid answer is settled.** A failed try leaves the attempt open, because
   the customer may still be on the page with another card; the return or the sweep closes it;
4. our own database failing → 503, so that SSLCommerz sends it again if it repeats failures.

MD5 is weak, and is SSLCommerz's choice. It only keeps strangers from making us ask about payments: a
forged notification that passed could not mark anything paid, since the answer comes from step 3.

Both routes leave the `writes` bucket (`@SkipThrottle`) for `payment-callback`. All notifications come
from a few SSLCommerz addresses, so more than `PAYMENT_CALLBACK_RATE_LIMIT` payments in one minute
would leave some to the sweep; raise it before the shop is that busy.

### Settings and the sandbox gate

Production refuses to boot with `sandbox.sslcommerz.com` as `PAYMENT_API_URL`: a test card would mark
a real order paid. Staging may use it. `PAYMENT_SANDBOX_ALLOWED=true` lifts the refusal so paying can
be tried on the live site before launch; beside `SEARCH_LISTING_ENABLED=true` it is refused again.

**Sandbox gate.** The built app was run against SSLCommerz's sandbox on 2026-12-30, with its test
cards, a local database and a public address for the two routes. What it settled:

1. **Query.** `APIConnect: DONE` with an `element` list. A page opened and not paid is `PROCESSING`, an
   unknown `tran_id` is one `INVALID` element; both read as pending. Then `VALIDATED` (`VALID` before the
   validation call), `FAILED` or `CANCELLED`.
2. **Refund.** `status: success` with a `refund_ref_id`, or `failed` with an `errorReason`. No id of ours
   (`refund_trans_id`) is needed.
3. **Paying again.** The old page opens again after a failed or a paid try, but the `tran_id` keeps its first
   ending: no second payment was recorded.
4. **Customer details.** The `01XXXXXXXXX` phone form, a Bangla name and address and a missing post code all
   open a page. So does an amount under 10 taka; only we refuse that.
5. **Risk.** "Success with risk" is a paid payment with `risk_level` 1. We confirm the order, hold it and log a
   warning: see "A payment the provider warned about". The hold was run there the same day: held from the
   browser's return, from the IPN alone and from the sweep, approved and picked, and cancelled with the refund
   accepted. An ordinary payment (`risk_level` 0) was not held. The same IPN sent again after the approval did
   not hold the order again, and one with a changed `risk_level` was refused.
6. **Refund access.** The sandbox store takes refunds with no IP address registered.
7. **Return.** The browser comes back with a form POST carrying `tran_id` in all three endings.
8. **IPN.** It reaches the `ipn_url` we send, for all three endings, about two seconds before the browser, and
   passes the signature check. A repeated one changes nothing; one with a changed field is refused.
9. **Refund query.** It repeats `refund_ref_id` and says `processing`, then `refunded`. The sandbox finishes a
   refund when it is asked about a few minutes later, and still answers `processing` that time.
10. **Part refunds.** SSLCommerz takes **one refund at a time** for a payment. While one is under way another
    is answered `processing`, "Already refund initiated!", with the first one's id, and nothing is started.
    We read that as a refusal: staff see a 502 with those words, and the sweep asks again after 30 minutes
    (`RefundRetryCooldownMinutes`). Once the first has finished the next is taken. More than was paid is
    refused.
11. **Ways to pay.** Visa, Mastercard and Amex, bKash, Nagad and Rocket, and net banking (Islami Bank and City
    Touch) were each paid. Net banking opens the same test page and is reported as a Visa card, so the sandbox
    says nothing about what a real bank does.
12. **A lost notification.** SSLCommerz did not repeat an IPN answered 503 in the 20 minutes we watched.
    The sweep found that payment. Do not count on a repeat.

Still open before real money, because the sandbox could not show it:

- the refund query's word for a refund SSLCommerz turned down after accepting it (`cancelled`). With a wrong
  word such a refund is reported after 14 days;
- whether the live store has refunds switched on and wants our server's IP address registered;
- which ways to pay the live store is given.

## The noop gateway refuses

`NoopPaymentGateway` is the default and **fails closed**: `charge` and `refund` return
`ok: false` (a refund refusal is `ambiguous: false`, since nothing was sent), `createCheckout`
returns `ok: false`, and `executeCheckout`/`queryCheckout` answer `error`, so it can never settle
anything. The opposite of `NoopSmsGateway`, deliberately: a gateway reporting success would mark
orders paid that nobody paid for. Cash on delivery is unaffected.

## Database-enforced guarantees

1. `amount_poysha > 0` — the direction says which way money went.
2. `gateway_reference` is **UNIQUE** — a replayed callback cannot record a payment twice, and only
   one automatic refund claim can exist per charge.
3. `gateway_transaction_id` is **UNIQUE** — one bKash trxID cannot back two ledger rows.
4. `ON DELETE RESTRICT` on the order — money is never deleted by deleting what it paid for.
5. `status <> 'CAPTURED' OR captured_at IS NOT NULL` — captured money always has a timestamp.

## RLS

Enabled and **forced with no policy at all**, which is a deny. This table names the staff member
who took the cash and carries gateway references usable in a dispute. Customers see what they paid
through the order endpoints. The wire format withholds `collectedBy`.

## Logging rules

- Never a token, credential, header, request or response body, PIN, card number or phone number.
  The bKash adapter logs the operation and coerced status codes only; the SSLCommerz adapter logs the
  operation, the HTTP status and a reason reduced to letters and basic punctuation.
- Remote codes pass through `safeCode` (letters and digits, at most 16 characters) before they
  reach a log or `failure_reason`.
- A thrown error inside the adapter is logged by `error.name` only, since a fetch error message can
  echo the URL or body.
- Every public method elsewhere logs with the error object first and a literal template.

## Not built yet

- bKash IPN (server-to-server notification) and agreement (saved-wallet) payments.
- A report of mismatched captures beyond the error log (R19 refunds them automatically).
- For SSLCommerz: the customer and staff screens.

## Conventions this module follows

1. Every public method wraps its body in `try`/`catch` and logs with the error object first.
2. Services return `ServiceResponse<T>`; only the controller turns that into an HTTP status.
3. Money is integer poysha (`BigInt`) end to end, widened only in the mapper.
4. Unit tests for every layer this module touches.
