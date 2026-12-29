import { STOCK_TABS_COPY } from '../../../lib/admin/stock/hubCopy';
import { ADMIN_STOCK_PATH, HUBS_PATH } from '../../../lib/admin/stock/query';
import { SectionTabs } from '../SectionTabs';

/** What is on the shelves, and the hubs they stand in. */
export function StockTabs({ current }: { current: 'stock' | 'hubs' }) {
  return (
    <SectionTabs
      label={STOCK_TABS_COPY.label}
      tabs={[
        { label: STOCK_TABS_COPY.stock, href: ADMIN_STOCK_PATH, current: current === 'stock' },
        { label: STOCK_TABS_COPY.hubs, href: HUBS_PATH, current: current === 'hubs' },
      ]}
    />
  );
}
