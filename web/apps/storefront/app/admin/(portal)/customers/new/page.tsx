import type { Metadata } from 'next';

import { NewCustomerView } from '../../../../../components/admin/customers/CustomerView';
import { NEW_CUSTOMER_COPY } from '../../../../../lib/admin/customers/copy';
import { NEW_CUSTOMER_PATH } from '../../../../../lib/admin/customers/query';
import { CUSTOMER_ROLES } from '../../../../../lib/admin/roles';
import { requireStaff } from '../../../../../lib/admin/session';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = { title: NEW_CUSTOMER_COPY.title };

export default async function AdminNewCustomerPage() {
  await requireStaff(NEW_CUSTOMER_PATH, CUSTOMER_ROLES);
  return <NewCustomerView />;
}
