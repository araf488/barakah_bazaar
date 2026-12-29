import type { Metadata } from 'next';

import { CustomersView } from '../../../../components/admin/customers/CustomersView';
import { listCustomers } from '../../../../lib/admin/customers/api';
import { CUSTOMERS_COPY } from '../../../../lib/admin/customers/copy';
import { customersHref, parseCustomerQuery } from '../../../../lib/admin/customers/query';
import { CUSTOMER_ROLES } from '../../../../lib/admin/roles';
import { requireStaff } from '../../../../lib/admin/session';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = { title: CUSTOMERS_COPY.title };

interface Props {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}

/** Every customer, newest first, for the roles that look after them. */
export default async function AdminCustomersPage({ searchParams }: Props) {
  const query = parseCustomerQuery(await searchParams);
  await requireStaff(customersHref(query), CUSTOMER_ROLES);
  return <CustomersView query={query} result={await listCustomers(query)} />;
}
