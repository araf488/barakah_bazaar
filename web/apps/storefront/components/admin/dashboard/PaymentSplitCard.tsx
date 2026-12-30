import type { PaymentShare, Sales } from '../../../lib/admin/dashboard/api';
import { PAYMENTS_CARD_COPY, RANGE_COPY } from '../../../lib/admin/dashboard/copy';
import { formatTaka } from '../../../lib/admin/dashboard/format';
import { PAYMENT_METHOD_LABELS } from '../../../lib/admin/orders/copy';
import { countLabel } from '../../../lib/admin/plural';
import type { PaymentMethod } from '../../../lib/checkout/api';
import { SplitBar } from './charts/SplitBar';
import { DashboardCard } from './DashboardCard';

/** Fixed to the method, whichever is larger. */
const COLOUR: Readonly<Record<PaymentMethod, string>> = {
  CASH_ON_DELIVERY: 'bg-chart-green',
  BKASH: 'bg-chart-plum',
  SSLCOMMERZ: 'bg-chart-gold',
};

/** "5 orders, ৳10,300", or the orders alone for a role that sees no money. */
const detailOf = ({ orders, salesPoysha }: PaymentShare): string => {
  const count = countLabel(PAYMENTS_CARD_COPY.orders, orders);
  return salesPoysha === undefined ? count : `${count}, ${formatTaka(salesPoysha)}`;
};

/** How the period's orders are paid, by share of orders. */
export function PaymentSplitCard({ sales: { payments, period } }: { sales: Sales }) {
  return (
    <DashboardCard title={PAYMENTS_CARD_COPY.title}>
      {payments.every((share) => share.orders === 0) ? (
        <p className="text-sm text-subtle">{RANGE_COPY[period.range].empty}</p>
      ) : (
        <SplitBar
          parts={payments.map((share) => ({
            key: share.method,
            label: PAYMENT_METHOD_LABELS[share.method],
            value: share.orders,
            detail: detailOf(share),
            colour: COLOUR[share.method],
          }))}
        />
      )}
    </DashboardCard>
  );
}
