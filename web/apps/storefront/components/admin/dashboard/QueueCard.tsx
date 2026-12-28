import { TriangleAlert } from 'lucide-react';
import Link from 'next/link';

import type { Queue, QueueItem } from '../../../lib/admin/dashboard/api';
import { QUEUE_COPY, SECTION_COPY } from '../../../lib/admin/dashboard/copy';
import { formatAge } from '../../../lib/admin/dashboard/format';
import { canOpenOrders } from '../../../lib/admin/dashboard/rules';
import { ADMIN_ORDERS_PATH, orderDetailPath } from '../../../lib/admin/orders/query';
import { countLabel, fill } from '../../../lib/admin/plural';
import type { StaffRole } from '../../../lib/admin/roles';
import { QUIET_BUTTON } from '../fields';
import { OrderStatusPill } from '../orders/OrderStatusPill';

// Two lines (number and status, then where and when) until there is room for one line of columns.
// The column widths are fixed, not fitted to each row, so they line up down the list.
const ROW =
  'grid min-h-11 grid-cols-[auto_minmax(0,1fr)] items-center gap-x-4 gap-y-1 rounded-xl border border-border px-3 py-2 xl:grid-cols-[11rem_minmax(0,1.4fr)_minmax(0,1fr)_4.5rem_8.5rem_12rem]';

function RowContent({ item, now }: { item: QueueItem; now: Date }) {
  return (
    <>
      <span dir="ltr" className="font-mono text-sm font-semibold whitespace-nowrap text-ink">
        {item.orderNumber}
      </span>
      <span className="flex flex-wrap justify-end gap-1.5 xl:order-last">
        {item.overdue ? (
          <span className="inline-flex items-center gap-1 rounded-full border border-red-200 bg-red-50 px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap text-red-800">
            <TriangleAlert aria-hidden="true" size={13} />
            {QUEUE_COPY.overdue}
          </span>
        ) : null}
        <OrderStatusPill status={item.status} />
      </span>
      <span className="col-span-2 flex min-w-0 flex-wrap gap-x-3 text-xs text-subtle xl:contents xl:text-sm">
        <span className="min-w-0 break-words">{item.slotLabel ?? QUEUE_COPY.noSlot}</span>
        <span className="min-w-0 break-words">{item.area}</span>
        <span>{countLabel(QUEUE_COPY.items, item.itemCount)}</span>
        <span>{fill(QUEUE_COPY.placed, { age: formatAge(item.placedAt, now) })}</span>
      </span>
    </>
  );
}

function Footer({ queue, linked }: { queue: Queue; linked: boolean }) {
  const shown = queue.items.length;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <p className="text-sm text-subtle">
        {queue.total > shown
          ? fill(SECTION_COPY.showing, { shown, total: queue.total })
          : countLabel(QUEUE_COPY.count, queue.total)}
      </p>
      {linked ? (
        <Link href={ADMIN_ORDERS_PATH} className={QUIET_BUTTON}>
          {QUEUE_COPY.viewAll}
        </Link>
      ) : null}
    </div>
  );
}

/** The orders to send, most urgent first. A role that cannot open orders reads the same rows. */
export function QueueCard({ queue, role, now }: { queue: Queue; role: StaffRole; now: Date }) {
  const linked = canOpenOrders(role);
  if (queue.items.length === 0) {
    return <p className="text-sm text-subtle">{QUEUE_COPY.empty}</p>;
  }
  return (
    <div className="space-y-3">
      <ol className="space-y-1.5">
        {queue.items.map((item) => (
          <li key={item.orderId}>
            {linked ? (
              <Link
                href={orderDetailPath(item.orderId)}
                className={`${ROW} transition-colors hover:border-brand`}
              >
                <RowContent item={item} now={now} />
              </Link>
            ) : (
              <div className={ROW}>
                <RowContent item={item} now={now} />
              </div>
            )}
          </li>
        ))}
      </ol>
      <Footer queue={queue} linked={linked} />
    </div>
  );
}
