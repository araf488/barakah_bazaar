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
  BUSINESS_COPY,
  CATALOG_COPY,
  CUSTOMERS_COPY,
  PROFIT_COPY,
  PROMOTIONS_CARD_COPY,
  RANGE_COPY,
  SALES_COPY,
} from '../../../lib/admin/dashboard/copy';
import type { DashboardRange, FeedQuery } from '../../../lib/admin/dashboard/query';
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
import { PaymentSplitCard } from './PaymentSplitCard';
import { ProfitCard } from './ProfitCard';
import { PromotionsCard } from './PromotionsCard';
import { RangePicker } from './RangePicker';
import { RatingsCard } from './RatingsCard';
import { SalesTrendCard } from './SalesTrendCard';
import { SectionError } from './SectionError';
import { SectionSkeleton } from './SectionSkeleton';
import { TopProductsCard } from './TopProductsCard';

const TITLE_ID = 'business-title';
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

/** Promo codes and profit beside the people who order, each card loading on its own. */
function PeopleAndPromotions({ role, range, now, retryHref }: BusinessProps) {
  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      <div className="min-w-0 space-y-4">
        {canSee('promotions', role) ? (
          <DashboardSection
            title={PROMOTIONS_CARD_COPY.title}
            what={PROMOTIONS_CARD_COPY.what}
            load={() => getPromotionReport(range)}
            retryHref={retryHref}
            skeletonRows={SKELETON_ROWS.promotions}
          >
            {(report) => <PromotionsCard report={report} />}
          </DashboardSection>
        ) : null}
        {canSee('profit', role) ? (
          <DashboardSection
            title={PROFIT_COPY.title}
            what={PROFIT_COPY.what}
            load={() => getProfit(range)}
            retryHref={retryHref}
            skeletonRows={SKELETON_ROWS.profit}
          >
            {(report) => <ProfitCard report={report} />}
          </DashboardSection>
        ) : null}
      </div>
      <div className="min-w-0 space-y-4">
        <DashboardSection
          title={CUSTOMERS_COPY.title}
          what={CUSTOMERS_COPY.what}
          load={() => getCustomerReport(range)}
          retryHref={retryHref}
          skeletonRows={SKELETON_ROWS.customers}
        >
          {(report) => <CustomersCard report={report} />}
        </DashboardSection>
        {canSee('newCustomers', role) ? (
          <NewCustomersSection now={now} retryHref={retryHref} />
        ) : null}
      </div>
    </div>
  );
}

/** "How is the business doing", over a period of the reader's choosing. */
export function BusinessSections({ feed, ...props }: BusinessProps & { feed: FeedQuery }) {
  const { role, range, retryHref } = props;
  return (
    <section aria-labelledby={TITLE_ID} className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <h2 id={TITLE_ID} className="font-display text-xl font-semibold text-ink">
            {BUSINESS_COPY.title}
          </h2>
          <p className="text-sm text-subtle">{RANGE_COPY[range].caption}</p>
        </div>
        <RangePicker range={range} feed={feed} />
      </div>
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
      {canSee('catalog', role) ? (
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
      ) : null}
      {canSee('customers', role) ? <PeopleAndPromotions {...props} /> : null}
    </section>
  );
}
