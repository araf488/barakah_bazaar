import { ChevronLeft } from 'lucide-react';
import Link from 'next/link';

import { productPath } from '../../../lib/admin/catalog/query';
import { formatDuration } from '../../../lib/admin/dashboard/format';
import { canOpenProducts } from '../../../lib/admin/dashboard/rules';
import type { Loaded } from '../../../lib/admin/orders/api';
import { fill } from '../../../lib/admin/plural';
import type { StaffRole } from '../../../lib/admin/roles';
import type {
  Hub,
  Paged,
  ProductStock,
  StockBatch,
  StockChange,
} from '../../../lib/admin/stock/api';
import { LINE_COPY, PRODUCT_STOCK_COPY, STORAGE_LABELS } from '../../../lib/admin/stock/copy';
import { ADMIN_STOCK_PATH, type ProductStockQuery } from '../../../lib/admin/stock/query';
import { BatchesPanel } from './BatchesPanel';
import { HistoryPanel } from './HistoryPanel';
import { HubStockPanel } from './HubStockPanel';
import { Pill, ReceiveLink } from './parts';

const MINUTES_PER_HOUR = 60;

/** "Keep chilled · Perishable · Keeps for 3 d". */
const keepingText = ({ storageType, isPerishable, shelfLifeHours }: ProductStock): string =>
  [
    STORAGE_LABELS[storageType],
    isPerishable ? PRODUCT_STOCK_COPY.perishable : null,
    shelfLifeHours === null
      ? null
      : fill(PRODUCT_STOCK_COPY.shelfLife, {
          time: formatDuration(shelfLifeHours * MINUTES_PER_HOUR),
        }),
  ]
    .filter(Boolean)
    .join(' · ');

/** One product's stock: its counts at each hub, its batches, and every change to them. */
export function ProductStockView({
  product,
  hubs,
  query,
  batches,
  changes,
  role,
}: {
  product: ProductStock;
  hubs: Hub[];
  query: ProductStockQuery;
  batches: Loaded<Paged<StockBatch>>;
  changes: Loaded<Paged<StockChange>>;
  role: StaffRole;
}) {
  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <div className="space-y-3">
        <Link
          href={ADMIN_STOCK_PATH}
          className="-ml-1 inline-flex min-h-11 items-center gap-1 text-sm font-medium text-subtle underline-offset-4 hover:text-brand hover:underline"
        >
          <ChevronLeft aria-hidden="true" size={16} />
          {PRODUCT_STOCK_COPY.back}
        </Link>
        <div className="flex flex-col items-start gap-4 sm:flex-row sm:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="min-w-0 font-display text-3xl font-semibold break-words text-ink">
                {product.nameEn}
              </h1>
              {product.isOnSale ? (
                <Pill tone="good">{PRODUCT_STOCK_COPY.onSale}</Pill>
              ) : (
                <Pill tone="quiet">{LINE_COPY.notOnSale}</Pill>
              )}
            </div>
            <p className="mt-1 text-sm text-subtle">{keepingText(product)}</p>
            {canOpenProducts(role) ? (
              <Link
                href={productPath(product.productId)}
                className="mt-1 inline-flex min-h-11 items-center text-sm font-semibold text-brand underline-offset-4 hover:underline"
              >
                {PRODUCT_STOCK_COPY.openCatalog}
              </Link>
            ) : null}
          </div>
          <ReceiveLink productId={product.productId} />
        </div>
      </div>
      <HubStockPanel product={product} hubs={hubs} />
      <div className="grid items-start gap-6 xl:grid-cols-2">
        <BatchesPanel productId={product.productId} query={query} result={batches} />
        <HistoryPanel productId={product.productId} query={query} result={changes} />
      </div>
    </div>
  );
}
