import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { OrderDetailView } from '../../../../../components/admin/orders/OrderDetailView';
import { getStaffOrder } from '../../../../../lib/admin/orders/api';
import { ORDER_DETAIL_COPY } from '../../../../../lib/admin/orders/copy';
import { orderDetailPath } from '../../../../../lib/admin/orders/query';
import { getOrderPayments } from '../../../../../lib/admin/payments/api';
import { ORDER_ROLES } from '../../../../../lib/admin/roles';
import { requireStaff } from '../../../../../lib/admin/session';

export const dynamic = 'force-dynamic';

const STATUS_NOT_FOUND = 404;
const STATUS_BAD_REQUEST = 400;

interface Props {
  params: Promise<{ id: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const result = await getStaffOrder((await params).id);
  return result.ok ? { title: result.data.orderNumber } : {};
}

/** One order and its money. An unknown or malformed id is the portal's 404. */
export default async function AdminOrderPage({ params }: Props) {
  const { id } = await params;
  await requireStaff(orderDetailPath(id), ORDER_ROLES);
  const [order, payments] = await Promise.all([getStaffOrder(id), getOrderPayments(id)]);
  if (!order.ok && (order.status === STATUS_NOT_FOUND || order.status === STATUS_BAD_REQUEST)) {
    notFound();
  }
  if (!order.ok) {
    return (
      <p role="alert" className="mx-auto max-w-6xl px-4 py-16 text-center text-sm text-ink">
        {ORDER_DETAIL_COPY.loadError}
      </p>
    );
  }
  return <OrderDetailView order={order.data} payments={payments} />;
}
