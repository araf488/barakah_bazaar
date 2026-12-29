import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { CustomerView } from '../../../../../components/admin/customers/CustomerView';
import { getCustomer, getCustomerOrders, isCustomer } from '../../../../../lib/admin/customers/api';
import { CUSTOMER_COPY, CUSTOMERS_COPY } from '../../../../../lib/admin/customers/copy';
import { customerPath, parsePasswordEmail } from '../../../../../lib/admin/customers/query';
import { CUSTOMER_ROLES, ORDER_ROLES, STAFF_ADMIN_ROLES } from '../../../../../lib/admin/roles';
import { requireStaff } from '../../../../../lib/admin/session';
import { hasJustMoved } from '../../../../../lib/admin/staff/query';

export const dynamic = 'force-dynamic';

/** A malformed id, a staff account asked for by support, and no such account. */
const NOT_A_CUSTOMER = new Set([400, 403, 404]);

interface Props {
  params: Promise<{ id: string }>;
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const result = await getCustomer((await params).id);
  return result.ok && isCustomer(result.data)
    ? { title: result.data.fullName ?? CUSTOMERS_COPY.noName }
    : {};
}

/** One customer and their latest orders. Anyone who is not a customer is the portal's 404. */
export default async function AdminCustomerPage({ params, searchParams }: Props) {
  const { id } = await params;
  const staff = await requireStaff(customerPath(id), CUSTOMER_ROLES);
  const [customer, orders] = await Promise.all([getCustomer(id), getCustomerOrders(id)]);
  if (customer.ok ? !isCustomer(customer.data) : NOT_A_CUSTOMER.has(customer.status)) {
    notFound();
  }
  if (!customer.ok) {
    return (
      <p role="alert" className="mx-auto max-w-6xl px-4 py-16 text-center text-sm text-ink">
        {CUSTOMER_COPY.loadError}
      </p>
    );
  }
  const query = await searchParams;
  return (
    <CustomerView
      customer={customer.data}
      orders={orders}
      passwordEmail={parsePasswordEmail(query)}
      hasLeftStaff={hasJustMoved(query)}
      canOpenOrders={ORDER_ROLES.includes(staff.role)}
      canMakeStaff={STAFF_ADMIN_ROLES.includes(staff.role)}
    />
  );
}
