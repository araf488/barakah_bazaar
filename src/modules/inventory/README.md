# Inventory module

**Status:** stock, receipts, adjustments and the ledger are live. Reservations are taken at checkout by the order module and released by its sweep (Phase 1)

Stock per hub, batch and expiry tracking, low-stock and expiring-batch alerts.

## Owned tables

- `warehouses` ✅ — one row per hub, dark store or shop
- `inventory` ✅ — rolling stock per (warehouse, variant)
- `inventory_batches` ✅ — one delivery, with its own expiry
- `stock_movements` ✅ — append-only ledger; every quantity change writes one
- `stock_reservations` ✅ — stock held for a checkout, with an expiry

## Why both `inventory` and `inventory_batches`

`inventory` is a rolling total kept alongside the batch rows it summarises. Sellable quantity
has to be answerable in one indexed read on every product page, which summing batches cannot
do. `stock_movements` is the ledger that makes the two reconcilable — without it a
discrepancy is visible but unexplainable.

## What can be sold

Available to sell = `quantityOnHand - expired - quantityReserved`, never below zero, per hub and
variant. Reserved stock is physically present but promised to an order. Expired stock is on the
shelf too, in batches whose `expires_at` has passed, and is waiting to be written off.

`sellable-stock.ts` is the one definition. The cart, checkout, dispatch and the stock list all use
it; `availableUnits` in `stock.sql.ts` is the same rule in SQL, so change the two together. Never
compute `onHand - reserved` anywhere else.

- **Units in no batch are sellable.** A positive adjustment, or a variant received without batches,
  has no expiry to judge.
- **A printed expiry date means the end of that day in Dhaka.** The portal sends 23:59:59.999, and the
  shelf-life ceiling on a receipt runs to the end of its Dhaka day, so the last good day is accepted.
- **Checkout looks twice.** The second look, `lockStockLevels`, locks the stock rows inside the
  order's transaction. The CHECK constraints cannot do this job: they know what is reserved, not
  what has expired.
- **Dispatch draws in-date batches only,** and is refused with a 409 when too few are left.
  Expiry is compared with now, so an order whose stock expired while it waited is caught here.
- **Adjustments still take expired batches first.** Writing off a named batch is the exact way.

## Routes for stock

All under `/admin/inventory`, for **SUPER_ADMIN and WAREHOUSE**.

| Route                                                          | What it does                                                        |
| -------------------------------------------------------------- | ------------------------------------------------------------------- |
| `GET /`                                                        | stock lines: `warehouseId`, `search`, `level`, `expiringWithinDays` |
| `GET /variants?search=`                                        | packs a delivery can be booked for, drafts included, 20 at most     |
| `GET /products/:productId`                                     | one product: its packs, and a line per hub                          |
| `GET /products/:productId/batches`                             | `state=live` (default), in the order they sell, or `state=empty`    |
| `GET /products/:productId/movements`                           | what changed the count, and who did it                              |
| `POST /receipts`, `POST /adjustments`                          | book a delivery; correct a count                                    |
| `POST /batches/:batchId/write-off`                             | throw away a batch, or `quantity` of it, for EXPIRY or DAMAGE       |
| `PATCH /warehouses/:warehouseId/variants/:variantId/low-level` | how few units count as low at that hub                              |
| `PATCH /batches/:batchId/cost`                                 | **SUPER_ADMIN only**: set or correct a purchase cost                |

- **Filters run in the database** (`stock.sql.ts`), so `totalItems` counts every match. The
  dashboard uses the same fragments, so its stock numbers and this list agree.
- **`level=low` means some are left, but no more than the level.** A hub with no level of its own
  uses `DefaultLowStockLevel` (5); 0 turns the alert off. `level` looks only at what is on sale in
  an open hub: a draft that has run out is not a shortage.
- **Only SUPER_ADMIN sees a purchase cost.** WAREHOUSE may enter one with a delivery, but no
  response to them carries it, not even as `null`.
- **Lock the `inventory` row before any of its batches.** Dispatch, adjustments and write-offs all
  do (`lockStockLevels`), so they queue instead of deadlocking, and a write-off sent twice takes
  the units once.
- **The changed line is read inside the transaction.** Read after the commit, a failed read would
  report a change that did happen as one to try again.
- A new level or cost writes an `admin_audit_log` row (`stock.low_level_changed`,
  `stock.cost_changed`) under the pack. Saving the value it already has writes nothing.

## Constraints live in Postgres, not only in code

`quantity_on_hand >= 0`, `quantity_reserved >= 0` and `quantity_reserved <= quantity_on_hand`
are CHECK constraints. An oversell that only the application prevents is one forgotten code
path away from happening.

Every foreign key is `RESTRICT`: a warehouse or variant that ever held stock is deactivated,
never deleted, or its history stops being resolvable. The one exception is
`stock_movements.batch_id`, which is `SET NULL` so a written-off batch can be purged while
its ledger entry survives.

## Hub lifecycle

Opening (`POST /admin/inventory/warehouses`), editing (`PATCH …/warehouses/:id`), taking a hub
out of service (`PATCH …/warehouses/:id/deactivate`) and putting it back
(`PATCH …/warehouses/:id/reactivate`) are open to **SUPER_ADMIN and WAREHOUSE**, through the
controller's class-level `@Roles`. The people who run the hubs own their lifecycle. MARKETING,
OPS and SUPPORT get 403. OPS may read the hub list (`GET …/warehouses`) and nothing else here: they
set each hub's delivery slots. Every change writes an `admin_audit_log` row (`warehouse.created`,
`warehouse.updated`, `warehouse.deactivated`, `warehouse.reactivated`) with the actor's id,
email and role, in the same transaction as the change.

Deactivation is refused, with 409 and nothing written, in this priority order:

1. **The hub still holds stock:** `WarehouseHoldsStock`. Those units would vanish from every
   stock screen while still on a shelf.
2. **It is the last active hub:** `LastActiveWarehouse`. Without an active hub there is
   nowhere to receive stock or route an order.
3. **It is the last active hub able to hold CHILLED or FROZEN:**
   `LastColdCapableWarehouseTemplate`. Every product in that condition would become
   unreceivable. The same refusal answers an edit (`PATCH …/warehouses/:id`) whose
   `storageTypes` drops a cold condition from such a hub.

### The lifecycle lock

Every one of those decisions is taken inside one transaction that first takes the Postgres
advisory lock `WarehouseLifecycleLockKey`, released at commit or rollback:

| Operation                                             | Lock form                             | Why                                                                                 |
| ----------------------------------------------------- | ------------------------------------- | ----------------------------------------------------------------------------------- |
| Deactivate, reactivate, edit that sets `storageTypes` | exclusive `pg_advisory_xact_lock`     | They change which hubs are active or what they can hold, so they run one at a time. |
| Stock receipt, stock adjustment                       | shared `pg_advisory_xact_lock_shared` | They never block each other, but they cannot overlap a deactivation.                |

So a deactivation either commits first, and the receipt then re-reads `isActive` under its
shared lock and is refused (`WarehouseInactive`, 409), or it waits for the receipt to commit
and then sees the stock it booked. A count read outside the lock would let two concurrent
deactivations of the last two hubs both succeed and leave none.
`test/warehouse-lifecycle.e2e-spec.ts` proves this against a real Postgres. The lock runs
through `$executeRaw`, not `$queryRaw`, because the pg adapter cannot map the `void` column
that the lock function returns. Edits that do not set `storageTypes` take no lock.

Positive stock adjustments are refused on an inactive hub (`WarehouseInactiveForAdjustment`,
409), re-checked under the shared lock; write-offs (negative deltas) are still allowed, as the
only way to clear stock stranded there.

### Responses

A successful deactivation or reactivation is the hub plus **`activeWarehousesRemaining`**: the
number of hubs active after the change. Both are idempotent: repeating one answers 200 with
the current count, writes nothing and adds no audit row. A database fault inside the
transaction answers 503. It never produces a false refusal. The receipt endpoint also refuses
an inactive hub up front, before the locked write, for a fast and clear answer.

## Reservations expire

A hold is taken when checkout starts and released when `expires_at` passes. A hold with no
expiry leaks stock permanently on every abandoned payment — the `(released_at, expires_at)`
index exists so the sweep is cheap.

## Design notes

- Stock writes are transactional with orders. A decrement that is not part of the order transaction will oversell.
- Batch expiry is the reason this module exists: doi and rosmalai are unsellable within hours, not days.
- Never expose a write path to `anon`/`authenticated` — this table is service_role only.

## Batches fall with the aggregate

`inventory.quantity_on_hand` and the sum of `inventory_batches.quantity` for the same
warehouse/variant must move together. `consumeFefo` in `batch-consumption.ts` is the one place
that draws stock off batches, and **both** callers use it: manual adjustments and order
dispatch.

They differ in one way: dispatch passes `inDateAt`, which leaves expired batches out.

They did not always agree. Dispatch used to decrement only the aggregate, so every sale widened a
gap between the two, and expiry picking kept selecting batches that had already been sold.
`prisma/sql/local/check-batch-drift.sql` is a read-only diagnostic for that damage.

## One movement per batch

A stock movement names the batch its units came off (`batch_id`). That is what makes "which
orders received batch X" answerable, which is the entire reason a grocery tracks expiry at
all. A line spanning two batches writes two movements whose deltas still sum to the quantity
that left.

When no batch covers the quantity — a variant that is not batch-tracked, or batch records
behind the shelf — the remainder is written as a movement with a null `batch_id` rather than
dropped, so the ledger still sums to what actually moved.

## Before writing code here

Copy the shape of `src/modules/catalog` — controller → service → repository,
with the mapper owning the wire format and constants in `<module>.constants.ts`.
The rules that apply to every module are in the repository README under
**Conventions**; the ones this module will get wrong if skipped:

1. Every public method on the controller, service and repository wraps its body
   in `try`/`catch` and logs with the error object first.
2. Services return `ServiceResponse<T>`; only the controller turns that into an
   HTTP status, via `unwrapOrThrow`.
3. Money is integer poysha (`BigInt`), converted to a number only in the mapper.
4. Unit tests for every layer this module touches, in the same commit.
5. Enable RLS on any table added here, in `prisma/rls/`, in the same commit.
