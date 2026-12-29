import { TriangleAlert } from 'lucide-react';
import Link from 'next/link';
import { type ReactNode, useId } from 'react';

import type {
  ExpiringBatch,
  Listed,
  StockAlerts,
  StockLevel,
} from '../../../lib/admin/dashboard/api';
import { SECTION_COPY, STOCK_COPY } from '../../../lib/admin/dashboard/copy';
import { formatDay } from '../../../lib/admin/dashboard/format';
import { countLabel, fill } from '../../../lib/admin/plural';
import { productStockPath } from '../../../lib/admin/stock/query';

type Line = StockLevel | ExpiringBatch;

/** Leads to the product's stock page, which every role that sees this card can open. */
function StockRow({ line, children }: { line: Line; children: ReactNode }) {
  return (
    <li>
      <Link
        href={productStockPath(line.productId)}
        className="flex min-h-11 items-center justify-between gap-3 py-2 text-sm underline-offset-4 hover:underline"
      >
        <span className="min-w-0">
          <span className="block font-medium break-words text-ink">
            {line.name}, {line.variant}
          </span>
          <span className="block text-xs text-subtle">{line.warehouse}</span>
        </span>
        <span className="shrink-0 text-right text-xs text-ink tabular-nums">{children}</span>
      </Link>
    </li>
  );
}

function StockList<T extends Line>({
  title,
  empty,
  list,
  children,
}: {
  title: string;
  empty: string;
  list: Listed<T>;
  children: (line: T) => ReactNode;
}) {
  const titleId = useId();
  const shown = list.items.length;
  return (
    <div className="min-w-0">
      <h4 id={titleId} className="text-sm font-semibold text-ink">
        {title} <span className="font-normal text-subtle tabular-nums">{list.total}</span>
      </h4>
      {shown === 0 ? (
        <p className="py-2 text-sm text-subtle">{empty}</p>
      ) : (
        <ul aria-labelledby={titleId} className="divide-y divide-border">
          {list.items.map((line, index) => (
            <StockRow key={index} line={line}>
              {children(line)}
            </StockRow>
          ))}
        </ul>
      )}
      {list.total > shown ? (
        <p className="pt-2 text-xs text-subtle">
          {fill(SECTION_COPY.showing, { shown, total: list.total })}
        </p>
      ) : null}
    </div>
  );
}

/** "3 left"; "2 short" when more is reserved than is on the shelf. */
const levelLabel = ({ available }: StockLevel): string =>
  available < 0
    ? fill(STOCK_COPY.short, { count: -available })
    : fill(STOCK_COPY.left, { count: available });

function Expiry({ batch, now }: { batch: ExpiringBatch; now: Date }) {
  const expired = new Date(batch.expiresAt) <= now;
  const text = fill(expired ? STOCK_COPY.expired : STOCK_COPY.expires, {
    date: formatDay(batch.expiresAt),
  });
  return (
    <>
      {batch.urgent ? (
        <span className="flex items-center justify-end gap-1 font-semibold text-red-800">
          <TriangleAlert aria-hidden="true" size={13} />
          {text}
        </span>
      ) : (
        <span className="block">{text}</span>
      )}
      <span className="block text-subtle">{countLabel(STOCK_COPY.units, batch.quantity)}</span>
    </>
  );
}

/** What has run out, what is about to, and what expires soon, at every hub. */
export function StockCard({ stock, now }: { stock: StockAlerts; now: Date }) {
  return (
    <div className="space-y-3">
      <div className="grid gap-x-8 gap-y-5 lg:grid-cols-3">
        <StockList title={STOCK_COPY.outOfStock} empty={STOCK_COPY.noneOut} list={stock.outOfStock}>
          {levelLabel}
        </StockList>
        <StockList title={STOCK_COPY.low} empty={STOCK_COPY.noneLow} list={stock.low}>
          {levelLabel}
        </StockList>
        <StockList
          title={STOCK_COPY.expiring}
          empty={STOCK_COPY.noneExpiring}
          list={stock.expiring}
        >
          {(batch) => <Expiry batch={batch} now={now} />}
        </StockList>
      </div>
      <p className="text-xs text-subtle">{STOCK_COPY.caption}</p>
    </div>
  );
}
