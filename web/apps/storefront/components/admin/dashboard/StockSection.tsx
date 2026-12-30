import { getStockAlerts } from '../../../lib/admin/dashboard/api';
import { OVERVIEW_TABS_COPY, STOCK_COPY, TAB_CAPTIONS } from '../../../lib/admin/dashboard/copy';
import { DashboardSection } from './DashboardSection';
import { OverviewHeading } from './OverviewHeading';
import { StockCard } from './StockCard';

const TITLE_ID = 'stock-title';
const SKELETON_ROWS = 10;

interface StockProps {
  now: Date;
  /** This page's address, for a failed card to draw it again. */
  retryHref: string;
}

/** "What do we have to buy or clear", at every hub. */
export function StockSection({ now, retryHref }: StockProps) {
  return (
    <section aria-labelledby={TITLE_ID} className="space-y-4">
      <OverviewHeading
        id={TITLE_ID}
        title={OVERVIEW_TABS_COPY.stock}
        caption={TAB_CAPTIONS.stock}
      />
      <DashboardSection
        title={STOCK_COPY.title}
        what={STOCK_COPY.what}
        load={getStockAlerts}
        retryHref={retryHref}
        skeletonRows={SKELETON_ROWS}
      >
        {(stock) => <StockCard stock={stock} now={now} />}
      </DashboardSection>
    </section>
  );
}
