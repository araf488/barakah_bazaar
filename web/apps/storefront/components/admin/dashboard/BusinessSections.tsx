import { type ReactNode, Suspense } from 'react';

import {
  type CatalogReport,
  getCatalogReport,
  getCustomerReport,
  getProfit,
  getPromotionReport,
  getSales,
  type Sales,
} from '../../../lib/admin/dashboard/api';
import {
  CATALOG_COPY,
  CUSTOMERS_COPY,
  OVERVIEW_TABS_COPY,
  PROFIT_COPY,
  PROMOTIONS_CARD_COPY,
  RANGE_COPY,
  SALES_COPY,
} from '../../../lib/admin/dashboard/copy';
import type { DashboardRange, OverviewTab } from '../../../lib/admin/dashboard/query';
import { canSee } from '../../../lib/admin/dashboard/rules';
import type { Loaded } from '../../../lib/admin/orders/api';
import type { StaffRole } from '../../../lib/admin/roles';
import { AreasCard } from './AreasCard';
import { CategoriesCard } from './CategoriesCard';
import { CustomersCard } from './CustomersCard';
import { DashboardSection } from './DashboardSection';
import { HoursCard } from './HoursCard';
import { KpiRow } from './KpiRow';
import { NewCustomersSection } from './NewCustomersCard';
import { NotSellingCard } from './NotSellingCard';
import { OverviewHeading } from './OverviewHeading';
import { PaymentSplitCard } from './PaymentSplitCard';
import { ProfitCard } from './ProfitCard';
import { PromotionsCard } from './PromotionsCard';
import { RangePicker } from './RangePicker';
import { RatingsCard } from './RatingsCard';
import { SalesTrendCard } from './SalesTrendCard';
import { SectionError } from './SectionError';
import { SectionSkeleton } from './SectionSkeleton';
import { TopProductsCard } from './TopProductsCard';

/** The tabs whose figures stand beside those of the period before. */
const COMPARED: readonly OverviewTab[] = ['sales', 'products'];
const CARD = 'rounded-2xl border border-border bg-white p-4 sm:p-5';
const SKELETON_ROWS = {
  figures: 2,
  main: 6,
  side: 6,
  promotions: 5,
  customers: 4,
  profit: 4,
} as const;

/** Two thirds for the main cards and a third for the side ones, stacked on narrower screens. */
function MainAndSide({ main, side }: { main: ReactNode; side: ReactNode }) {
  return (
    <div className="grid items-start gap-4 xl:grid-cols-3">
      <div className="min-w-0 space-y-4 xl:col-span-2">{main}</div>
      <div className="grid min-w-0 items-start gap-4 md:grid-cols-2 xl:grid-cols-1">{side}</div>
    </div>
  );
}

function SkeletonCard({ rows }: { rows: number }) {
  return (
    <div className={CARD}>
      <SectionSkeleton rows={rows} />
    </div>
  );
}

function CardsSkeleton() {
  return (
    <MainAndSide
      main={<SkeletonCard rows={SKELETON_ROWS.main} />}
      side={<SkeletonCard rows={SKELETON_ROWS.side} />}
    />
  );
}

/** The sales figures: headline numbers, then the charts behind them. */
export function SalesCards({ sales }: { sales: Sales }) {
  // Within one day the trend is already by the hour, and the hour chart would only repeat it.
  const showsHours = sales.period.bucket === 'day';
  return (
    <div className="space-y-4">
      <KpiRow sales={sales} />
      <MainAndSide
        main={
          <>
            <SalesTrendCard sales={sales} />
            {showsHours ? <HoursCard sales={sales} /> : null}
          </>
        }
        side={
          <>
            <PaymentSplitCard sales={sales} />
            <AreasCard sales={sales} />
          </>
        }
      />
    </div>
  );
}

/** What sells, what does not, and what buyers thought of it. */
export function CatalogCards({ report }: { report: CatalogReport }) {
  return (
    <MainAndSide
      main={
        <>
          <TopProductsCard report={report} />
          <NotSellingCard report={report} />
        </>
      }
      side={
        <>
          <CategoriesCard report={report} />
          <RatingsCard report={report} />
        </>
      }
    />
  );
}

interface CardsBodyProps<T> {
  what: string;
  range: DashboardRange;
  retryHref: string;
  load: (range: DashboardRange) => Promise<Loaded<T>>;
  children: (data: T) => ReactNode;
}

/** Several cards drawn from one answer of the API, so they load, and fail, as one. */
async function CardsBody<T>({ what, range, retryHref, load, children }: CardsBodyProps<T>) {
  const result = await load(range);
  return result.ok ? (
    children(result.data)
  ) : (
    <div className={CARD}>
      <SectionError what={what} retryHref={retryHref} />
    </div>
  );
}

interface BusinessProps {
  role: StaffRole;
  range: DashboardRange;
  now: Date;
  /** This page's address, for a failed card to draw it again. */
  retryHref: string;
}

/** One tab that reports on a period of the reader's choosing. */
function PeriodSection({
  tab,
  range,
  children,
}: {
  tab: OverviewTab;
  range: DashboardRange;
  children: ReactNode;
}) {
  const titleId = `${tab}-title`;
  const { caption, current } = RANGE_COPY[range];
  return (
    <section aria-labelledby={titleId} className="space-y-4">
      <OverviewHeading
        id={titleId}
        title={OVERVIEW_TABS_COPY[tab]}
        caption={COMPARED.includes(tab) ? caption : current}
      >
        <RangePicker tab={tab} range={range} />
      </OverviewHeading>
      {children}
    </section>
  );
}

type ReportProps = Pick<BusinessProps, 'range' | 'retryHref'>;

/** "How is the business doing". */
export function SalesSection({ range, retryHref }: ReportProps) {
  return (
    <PeriodSection tab="sales" range={range}>
      <Suspense
        fallback={
          <div className="space-y-4">
            <SkeletonCard rows={SKELETON_ROWS.figures} />
            <CardsSkeleton />
          </div>
        }
      >
        <CardsBody what={SALES_COPY.what} range={range} retryHref={retryHref} load={getSales}>
          {(sales) => <SalesCards sales={sales} />}
        </CardsBody>
      </Suspense>
    </PeriodSection>
  );
}

/** "What is left of it", for the owner. */
export function ProfitSection({ range, retryHref }: ReportProps) {
  return (
    <PeriodSection tab="profit" range={range}>
      <DashboardSection
        title={PROFIT_COPY.title}
        what={PROFIT_COPY.what}
        load={() => getProfit(range)}
        retryHref={retryHref}
        skeletonRows={SKELETON_ROWS.profit}
      >
        {(report) => <ProfitCard report={report} />}
      </DashboardSection>
    </PeriodSection>
  );
}

/** "What should we stock more, or less, of". */
export function ProductsSection({ range, retryHref }: ReportProps) {
  return (
    <PeriodSection tab="products" range={range}>
      <Suspense fallback={<CardsSkeleton />}>
        <CardsBody
          what={CATALOG_COPY.what}
          range={range}
          retryHref={retryHref}
          load={getCatalogReport}
        >
          {(report) => <CatalogCards report={report} />}
        </CardsBody>
      </Suspense>
    </PeriodSection>
  );
}

/** "Who buys, and what brings them back": the people who order beside the promo codes they use. */
export function CustomersSection({ role, range, now, retryHref }: BusinessProps) {
  return (
    <PeriodSection tab="customers" range={range}>
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <DashboardSection
          title={CUSTOMERS_COPY.title}
          what={CUSTOMERS_COPY.what}
          load={() => getCustomerReport(range)}
          retryHref={retryHref}
          skeletonRows={SKELETON_ROWS.customers}
        >
          {(report) => <CustomersCard report={report} />}
        </DashboardSection>
        <div className="min-w-0 space-y-4">
          <DashboardSection
            title={PROMOTIONS_CARD_COPY.title}
            what={PROMOTIONS_CARD_COPY.what}
            load={() => getPromotionReport(range)}
            retryHref={retryHref}
            skeletonRows={SKELETON_ROWS.promotions}
          >
            {(report) => <PromotionsCard report={report} />}
          </DashboardSection>
          {canSee('newCustomers', role) ? (
            <NewCustomersSection now={now} retryHref={retryHref} />
          ) : null}
        </div>
      </div>
    </PeriodSection>
  );
}
