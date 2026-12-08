import type { Metadata } from 'next';

import { OrdersView } from '../../../../components/admin/orders/OrdersView';
import { listStaffOrders } from '../../../../lib/admin/orders/api';
import { ORDERS_COPY } from '../../../../lib/admin/orders/copy';
import { ordersHref, parseOrderQuery } from '../../../../lib/admin/orders/query';
import { ORDER_ROLES } from '../../../../lib/admin/roles';
import { requireStaff } from '../../../../lib/admin/session';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = { title: ORDERS_COPY.title };

interface Props {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}

/** Every order, newest first, for the roles that run them. */
export default async function AdminOrdersPage({ searchParams }: Props) {
  const query = parseOrderQuery(await searchParams);
  await requireStaff(ordersHref(query), ORDER_ROLES);
  return <OrdersView query={query} result={await listStaffOrders(query)} />;
}
