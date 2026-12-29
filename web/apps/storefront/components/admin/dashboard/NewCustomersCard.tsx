import Link from 'next/link';

import { customerPath } from '../../../lib/admin/customers/query';
import { getNewCustomers, type NewCustomer } from '../../../lib/admin/dashboard/api';
import { NEW_CUSTOMERS_COPY } from '../../../lib/admin/dashboard/copy';
import { formatAge } from '../../../lib/admin/dashboard/format';
import { fill } from '../../../lib/admin/plural';
import { DashboardSection } from './DashboardSection';

const SKELETON_ROWS = 5;

/**
 * The newest accounts, and whether each can be reached. It shows no email or phone number: those are
 * on the customer's page, which every role that sees this card may open.
 */
export function NewCustomersCard({ items, now }: { items: readonly NewCustomer[]; now: Date }) {
  if (items.length === 0) {
    return <p className="text-sm text-subtle">{NEW_CUSTOMERS_COPY.empty}</p>;
  }
  const { email, phone } = NEW_CUSTOMERS_COPY;
  return (
    <ul className="-my-2 divide-y divide-border">
      {items.map((customer) => (
        <li key={customer.id} className="flex items-baseline justify-between gap-4 py-2.5 text-sm">
          <span className="min-w-0">
            <Link
              href={customerPath(customer.id)}
              prefetch={false}
              className="-my-3 block py-3 font-medium break-words text-brand underline-offset-4 hover:underline"
            >
              {customer.fullName ?? NEW_CUSTOMERS_COPY.noName}
            </Link>
            <span className="block text-subtle">
              {customer.emailVerified ? email.yes : email.no},{' '}
              {(customer.phoneVerified ? phone.yes : phone.no).toLowerCase()}
            </span>
          </span>
          <span className="shrink-0 text-subtle">
            {fill(NEW_CUSTOMERS_COPY.joined, { age: formatAge(customer.createdAt, now) })}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** The card with its own loading and failure. Its place on the page depends on the role. */
export function NewCustomersSection({ now, retryHref }: { now: Date; retryHref: string }) {
  return (
    <DashboardSection
      title={NEW_CUSTOMERS_COPY.title}
      what={NEW_CUSTOMERS_COPY.what}
      load={getNewCustomers}
      retryHref={retryHref}
      skeletonRows={SKELETON_ROWS}
    >
      {({ items }) => <NewCustomersCard items={items} now={now} />}
    </DashboardSection>
  );
}
