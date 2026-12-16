import Link from 'next/link';

import { CATALOG_COPY } from '../../../lib/admin/catalog/copy';
import { CATALOG_PATHS } from '../../../lib/admin/catalog/query';

type Tab = 'products' | 'categories' | 'import';

const TABS: readonly { key: Tab; href: string }[] = [
  { key: 'products', href: CATALOG_PATHS.products },
  { key: 'categories', href: CATALOG_PATHS.categories },
  { key: 'import', href: CATALOG_PATHS.import },
];

/** The catalog's three pages, the current one marked. Wraps on a narrow screen. */
export function CatalogTabs({ current }: { current: Tab }) {
  return (
    <nav aria-label={CATALOG_COPY.tabsLabel} className="border-b border-border">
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
              {CATALOG_COPY.tabs[tab.key]}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
