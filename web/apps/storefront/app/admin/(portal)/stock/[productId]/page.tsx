import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { ProductStockView } from '../../../../../components/admin/stock/ProductStockView';
import { STOCK_ROLES } from '../../../../../lib/admin/roles';
import { requireStaff } from '../../../../../lib/admin/session';
import {
  getProductStock,
  listBatches,
  listHubs,
  listStockChanges,
} from '../../../../../lib/admin/stock/api';
import { PRODUCT_STOCK_COPY } from '../../../../../lib/admin/stock/copy';
import { parseProductStockQuery, productStockHref } from '../../../../../lib/admin/stock/query';

export const dynamic = 'force-dynamic';

const STATUS_NOT_FOUND = 404;
const STATUS_BAD_REQUEST = 400;

interface Props {
  params: Promise<{ productId: string }>;
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const result = await getProductStock((await params).productId);
  return result.ok ? { title: result.data.nameEn } : {};
}

/** One product's stock. An unknown or malformed id is the portal's 404. */
export default async function AdminProductStockPage({ params, searchParams }: Props) {
  const { productId } = await params;
  const query = parseProductStockQuery(await searchParams);
  const staff = await requireStaff(productStockHref(productId, query), STOCK_ROLES);
  const [product, hubs, batches, changes] = await Promise.all([
    getProductStock(productId),
    listHubs(),
    listBatches(productId, query.batches, query.batchPage),
    listStockChanges(productId, query.historyPage),
  ]);
  if (
    !product.ok &&
    (product.status === STATUS_NOT_FOUND || product.status === STATUS_BAD_REQUEST)
  ) {
    notFound();
  }
  if (!product.ok) {
    return (
      <p role="alert" className="mx-auto max-w-6xl px-4 py-16 text-center text-sm text-ink">
        {PRODUCT_STOCK_COPY.loadError}
      </p>
    );
  }
  return (
    <ProductStockView
      product={product.data}
      hubs={hubs.ok ? hubs.data : []}
      query={query}
      batches={batches}
      changes={changes}
      role={staff.role}
    />
  );
}
