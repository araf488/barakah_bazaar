import Link from 'next/link';
import type { ReactNode } from 'react';

export interface SectionTab {
  label: string;
  href: string;
  current: boolean;
}

interface SectionTabsProps {
  label: string;
  tabs: readonly SectionTab[];
  /** `false` for tabs whose data is only worth fetching once asked for. */
  prefetch?: false;
  /** Shown in a tab's top corner; it reads the link's own status. */
  pending?: ReactNode;
}

/** The pages of one section, the current one marked. */
export function SectionTabs({ label, tabs, prefetch, pending }: SectionTabsProps) {
  return (
    <nav aria-label={label} className="border-b border-border">
      <ul className="-mb-px flex flex-wrap gap-x-1">
        {tabs.map((tab) => (
          <li key={tab.href}>
            <Link
              href={tab.href}
              prefetch={prefetch ?? null}
              aria-current={tab.current ? 'page' : undefined}
              className={`relative inline-flex min-h-11 items-center border-b-2 px-3 text-sm font-semibold transition-colors ${
                tab.current
                  ? 'border-brand text-brand'
                  : 'border-transparent text-subtle hover:text-ink'
              }`}
            >
              {tab.label}
              {pending}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
