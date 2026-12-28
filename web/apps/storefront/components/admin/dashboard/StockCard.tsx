import { TriangleAlert } from 'lucide-react';
import Link from 'next/link';
import { type ReactNode, useId } from 'react';

import { productPath } from '../../../lib/admin/catalog/query';
import type {
  ExpiringBatch,
  Listed,
  StockAlerts,
  StockLevel,
} from '../../../lib/admin/dashboard/api';
import { SECTION_COPY, STOCK_COPY } from '../../../lib/admin/dashboard/copy';
import { formatDay } from '../../../lib/admin/dashboard/format';
import { canOpenProducts } from '../../../lib/admin/dashboard/rules';
import { countLabel, fill } from '../../../lib/admin/plural';
import type { StaffRole } from '../../../lib/admin/roles';

const ROW = 'flex min-h-11 items-center justify-between gap-3 py-2 text-sm';

type Line = StockLevel | ExpiringBatch;

function StockRow({
  line,
  linked,
  children,
}: {
  line: Line;
  linked: boolean;
  children: ReactNode;
}) {
  const content = (
    <>
      <span className="min-w-0">
        <span className="block font-medium break-words text-ink">
          {line.name}, {line.variant}
        </span>
        <span className="block text-xs text-subtle">{line.warehouse}</span>
      </span>
      <span className="shrink-0 text-right text-xs text-ink tabular-nums">{children}</span>
    </>
  );
  return (
    <li>
      {linked ? (
        <Link
          href={productPath(line.productId)}
          className={`${ROW} underline-offset-4 hover:underline`}
        >
          {content}
        </Link>
      ) : (
        <div className={ROW}>{content}</div>
      )}
    </li>
  );
}

function StockList<T extends Line>({
  title,
  empty,
  list,
  linked,
  children,
}: {
  title: string;
  empty: string;
  list: Listed<T>;
  linked: boolean;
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
            <StockRow key={index} line={line} linked={linked}>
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
export function StockCard({
  stock,
  role,
  now,
}: {
  stock: StockAlerts;
  role: StaffRole;
  now: Date;
}) {
  const linked = canOpenProducts(role);
  return (
    <div className="space-y-3">
      <div className="grid gap-x-8 gap-y-5 lg:grid-cols-3">
        <StockList
          title={STOCK_COPY.outOfStock}
          empty={STOCK_COPY.noneOut}
          list={stock.outOfStock}
          linked={linked}
        >
          {levelLabel}
        </StockList>
        <StockList
          title={STOCK_COPY.low}
          empty={STOCK_COPY.noneLow}
          list={stock.low}
          linked={linked}
        >
          {levelLabel}
        </StockList>
        <StockList
          title={STOCK_COPY.expiring}
          empty={STOCK_COPY.noneExpiring}
          list={stock.expiring}
          linked={linked}
        >
          {(batch) => <Expiry batch={batch} now={now} />}
        </StockList>
      </div>
      <p className="text-xs text-subtle">{STOCK_COPY.caption}</p>
    </div>
  );
}
