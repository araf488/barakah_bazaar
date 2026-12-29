import type { Metadata } from 'next';

import { StockView } from '../../../../components/admin/stock/StockView';
import { STOCK_ROLES } from '../../../../lib/admin/roles';
import { requireStaff } from '../../../../lib/admin/session';
import { listHubs, listStock } from '../../../../lib/admin/stock/api';
import { STOCK_COPY } from '../../../../lib/admin/stock/copy';
import { parseStockQuery, stockHref } from '../../../../lib/admin/stock/query';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = { title: STOCK_COPY.title };

interface Props {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}

/** Stock at every hub, for the roles that run it. */
export default async function AdminStockPage({ searchParams }: Props) {
  const query = parseStockQuery(await searchParams);
  await requireStaff(stockHref(query), STOCK_ROLES);
  const [result, hubs] = await Promise.all([listStock(query), listHubs()]);
  return <StockView query={query} result={result} hubs={hubs.ok ? hubs.data : []} />;
}
