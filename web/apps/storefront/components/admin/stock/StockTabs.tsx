import Link from 'next/link';

import { STOCK_TABS_COPY } from '../../../lib/admin/stock/hubCopy';
import { ADMIN_STOCK_PATH, HUBS_PATH } from '../../../lib/admin/stock/query';

type Tab = 'stock' | 'hubs';

const TABS: readonly { key: Tab; href: string }[] = [
  { key: 'stock', href: ADMIN_STOCK_PATH },
  { key: 'hubs', href: HUBS_PATH },
];

/** What is on the shelves, and the hubs they stand in; the current page marked. */
export function StockTabs({ current }: { current: Tab }) {
  return (
    <nav aria-label={STOCK_TABS_COPY.label} className="border-b border-border">
      <ul className="-mb-px flex flex-wrap gap-x-1">
        {TABS.map((tab) => (
          <li key={tab.key}>
            <Link
              href={tab.href}
              aria-current={tab.key === current ? 'page' : undefined}
              className={`inline-flex min-h-11 items-center border-b-2 px-3 text-sm font-semibold transition-colors ${
                tab.key === current
                  ? 'border-brand text-brand'
                  : 'border-transparent text-subtle hover:text-ink'
              }`}
            >
              {STOCK_TABS_COPY[tab.key]}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
