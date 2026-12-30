import { formatCount, formatPoysha, POYSHA_PER_TAKA } from '@barakah/ui';
import { FlaskConical } from 'lucide-react';

import { GLANCE_COPY, OVERVIEW_TABS_COPY, TAB_CAPTIONS } from '../../../lib/admin/dashboard/copy';
import {
  formatCompactCount,
  formatCompactTaka,
  formatTaka,
  formatTrendKey,
} from '../../../lib/admin/dashboard/format';
import { canSee } from '../../../lib/admin/dashboard/rules';
import {
  type Glance,
  type GlanceCategory,
  sampleGlance,
  type StockHealth,
} from '../../../lib/admin/dashboard/sample';
import { STATUS_LABELS } from '../../../lib/admin/orders/copy';
import { countLabel } from '../../../lib/admin/plural';
import type { StaffRole } from '../../../lib/admin/roles';
import type { OrderStatus } from '../../../lib/checkout/api';
import { ChartTable } from './charts/ChartTable';
import type { ChartColourName } from './charts/colours';
import { Donut } from './charts/Donut';
import {
  type StackColumn,
  StackedColumns,
  type StackSeries,
  totalOf,
} from './charts/StackedColumns';
import { DashboardCard } from './DashboardCard';
import { GlanceTiles } from './GlanceTiles';
import { HoursCard } from './HoursCard';
import { MainAndSide } from './MainAndSide';
import { OverviewHeading } from './OverviewHeading';
import { PaymentSplitCard } from './PaymentSplitCard';
import { SalesTrendCard } from './SalesTrendCard';
import { TrafficCard } from './TrafficCard';

const TITLE_ID = 'glance-title';

const STATUS_COLOURS: Readonly<Record<OrderStatus, ChartColourName>> = {
  PLACED: 'gold',
  CONFIRMED: 'blue',
  PICKING: 'coral',
  DISPATCHED: 'plum',
  DELIVERED: 'green',
  CANCELLED: 'grey',
  REFUNDED: 'grey',
};

const CATEGORIES: readonly (StackSeries & { key: GlanceCategory })[] = [
  { key: 'dates', label: 'Dates and nuts', colour: 'gold' },
  { key: 'dairy', label: 'Doi and sweets', colour: 'blue' },
  { key: 'groceries', label: 'Groceries', colour: 'coral' },
  { key: 'fruit', label: 'Fresh fruit', colour: 'teal' },
  { key: 'care', label: 'Care products', colour: 'plum' },
];

const CUSTOMER_KINDS: readonly StackSeries[] = [
  { key: 'returning', label: GLANCE_COPY.returning, colour: 'blue' },
  { key: 'firstOrder', label: GLANCE_COPY.firstOrder, colour: 'coral' },
];

const STOCK_PARTS: readonly { key: keyof StockHealth; colour: ChartColourName }[] = [
  { key: 'enough', colour: 'green' },
  { key: 'low', colour: 'gold' },
  { key: 'out', colour: 'plum' },
];

/** So nobody takes these numbers for the shop's own. */
function SampleNotice() {
  return (
    <div
      role="note"
      className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
    >
      <FlaskConical aria-hidden="true" size={18} className="mt-0.5 shrink-0" />
      <p className="min-w-0">
        <strong className="font-semibold">{GLANCE_COPY.sampleTitle}.</strong>{' '}
        {GLANCE_COPY.sampleBody}
      </p>
    </div>
  );
}

function StatusCard({ statuses }: Pick<Glance, 'statuses'>) {
  const total = statuses.reduce((sum, { orders }) => sum + orders, 0);
  return (
    <DashboardCard title={GLANCE_COPY.statusTitle}>
      <Donut
        unit={countLabel(GLANCE_COPY.ordersTotal, total)}
        parts={statuses.map(({ status, orders }) => ({
          key: status,
          label: STATUS_LABELS[status],
          value: orders,
          colour: STATUS_COLOURS[status],
        }))}
      />
    </DashboardCard>
  );
}

function StockHealthCard({ stock }: Pick<Glance, 'stock'>) {
  const total = stock.enough + stock.low + stock.out;
  return (
    <DashboardCard title={GLANCE_COPY.stockTitle}>
      <Donut
        unit={countLabel(GLANCE_COPY.products, total)}
        parts={STOCK_PARTS.map(({ key, colour }) => ({
          key,
          label: GLANCE_COPY.stock[key],
          value: stock[key],
          colour,
        }))}
      />
    </DashboardCard>
  );
}

interface StackCardProps {
  title: string;
  series: readonly StackSeries[];
  columns: readonly StackColumn[];
  isMoney: boolean;
}

/** Seven days of columns, with every number in the table under them. */
function StackCard({ title, series, columns, isMoney }: StackCardProps) {
  const exact = isMoney ? formatPoysha : formatCount;
  return (
    <DashboardCard title={title}>
      <StackedColumns
        series={series}
        columns={columns}
        unit={isMoney ? POYSHA_PER_TAKA : 1}
        formatTick={isMoney ? formatCompactTaka : formatCompactCount}
        formatValue={isMoney ? formatTaka : formatCount}
      />
      <ChartTable
        caption={title}
        columns={[GLANCE_COPY.day, GLANCE_COPY.total, ...series.map(({ label }) => label)]}
        rows={columns.map((column) => ({
          key: column.key,
          cells: [
            column.label,
            exact(totalOf(column)),
            ...column.values.map((value) => exact(value)),
          ],
        }))}
      />
    </DashboardCard>
  );
}

const dayLabel = (key: string): string => formatTrendKey('day', key);

function CategoriesStack({ categories }: Pick<Glance, 'categories'>) {
  return (
    <StackCard
      title={GLANCE_COPY.categoriesTitle}
      series={CATEGORIES}
      columns={categories.map(({ key, salesPoysha }) => ({
        key,
        label: dayLabel(key),
        values: CATEGORIES.map((category) => salesPoysha[category.key]),
      }))}
      isMoney
    />
  );
}

function CustomersStack({ customers }: Pick<Glance, 'customers'>) {
  return (
    <StackCard
      title={GLANCE_COPY.customersTitle}
      series={CUSTOMER_KINDS}
      columns={customers.map(({ key, returning, firstOrder }) => ({
        key,
        label: dayLabel(key),
        values: [returning, firstOrder],
      }))}
      isMoney={false}
    />
  );
}

/** The wide charts this role has. Whoever has no category chart gets the busy hours instead. */
function WideCharts({ role, glance }: { role: StaffRole; glance: Glance }) {
  const seesSales = canSee('sales', role);
  const seesCategories = canSee('catalog', role);
  return (
    <>
      {seesSales ? <SalesTrendCard sales={glance.sales} /> : null}
      {seesCategories ? <CategoriesStack categories={glance.categories} /> : null}
      {seesSales && !seesCategories ? <HoursCard sales={glance.sales} /> : null}
      {canSee('customers', role) || canSee('newCustomers', role) ? (
        <CustomersStack customers={glance.customers} />
      ) : null}
    </>
  );
}

function SideCharts({ role, glance }: { role: StaffRole; glance: Glance }) {
  return (
    <>
      <StatusCard statuses={glance.statuses} />
      {canSee('sales', role) ? <PaymentSplitCard sales={glance.sales} /> : null}
      {canSee('stock', role) ? <StockHealthCard stock={glance.stock} /> : null}
    </>
  );
}

/** What opens after sign-in: the shop in charts, in the parts that belong to this role. */
export function GlanceSection({ role, now }: { role: StaffRole; now: Date }) {
  const glance = sampleGlance(role, now);
  const seesWide = (['sales', 'catalog', 'customers', 'newCustomers'] as const).some((section) =>
    canSee(section, role),
  );
  const side = <SideCharts role={role} glance={glance} />;

  return (
    <section aria-labelledby={TITLE_ID} className="space-y-4">
      <OverviewHeading
        id={TITLE_ID}
        title={OVERVIEW_TABS_COPY.glance}
        caption={TAB_CAPTIONS.glance}
      />
      <SampleNotice />
      <GlanceTiles glance={glance} />
      <TrafficCard traffic={glance.traffic} />
      {seesWide ? (
        <MainAndSide main={<WideCharts role={role} glance={glance} />} side={side} />
      ) : (
        <div className="grid items-start gap-4 lg:grid-cols-2">{side}</div>
      )}
    </section>
  );
}
