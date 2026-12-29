import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import {
  ReceiveProductView,
  ReceiveSearchView,
} from '../../../../../components/admin/stock/ReceiveView';
import { STOCK_ROLES } from '../../../../../lib/admin/roles';
import { requireStaff } from '../../../../../lib/admin/session';
import { getProductStock, listHubs, searchPacks } from '../../../../../lib/admin/stock/api';
import { RECEIVE_COPY } from '../../../../../lib/admin/stock/copy';
import { parseReceiveQuery, receiveHref } from '../../../../../lib/admin/stock/query';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = { title: RECEIVE_COPY.title };

const STATUS_NOT_FOUND = 404;
const STATUS_BAD_REQUEST = 400;

interface Props {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}

/** A delivery: find the product, then book what arrived. An unknown product is the portal's 404. */
export default async function AdminReceivePage({ searchParams }: Props) {
  const query = parseReceiveQuery(await searchParams);
  await requireStaff(receiveHref(query), STOCK_ROLES);
  const { product: productId, pack, search } = query;
  if (!productId) {
    return <ReceiveSearchView search={search} result={search ? await searchPacks(search) : null} />;
  }
  const [product, hubs] = await Promise.all([getProductStock(productId), listHubs()]);
  if (
    !product.ok &&
    (product.status === STATUS_NOT_FOUND || product.status === STATUS_BAD_REQUEST)
  ) {
    notFound();
  }
  if (!product.ok) {
    return (
      <p role="alert" className="mx-auto max-w-6xl px-4 py-16 text-center text-sm text-ink">
        {RECEIVE_COPY.productError}
      </p>
    );
  }
  // Keyed, so that choosing another product or pack starts an empty form.
  const key = [productId, pack].join();
  return <ReceiveProductView key={key} product={product.data} pack={pack} hubs={hubs} />;
}
