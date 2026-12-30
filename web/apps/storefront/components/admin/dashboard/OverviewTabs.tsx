import { OVERVIEW_TABS_COPY } from '../../../lib/admin/dashboard/copy';
import {
  type DashboardRange,
  overviewHref,
  type OverviewTab,
} from '../../../lib/admin/dashboard/query';
import { tabsFor } from '../../../lib/admin/dashboard/rules';
import type { StaffRole } from '../../../lib/admin/roles';
import { SectionTabs } from '../SectionTabs';
import { RangePending } from './RangePending';

interface OverviewTabsProps {
  role: StaffRole;
  current: OverviewTab;
  /** Carried from tab to tab, so a period is chosen once. */
  range: DashboardRange;
}

/** The parts of the dashboard this role has, one open at a time. Nothing to choose from one. */
export function OverviewTabs({ role, current, range }: OverviewTabsProps) {
  const tabs = tabsFor(role);
  if (tabs.length < 2) {
    return null;
  }
  return (
    <SectionTabs
      label={OVERVIEW_TABS_COPY.label}
      tabs={tabs.map((tab) => ({
        label: OVERVIEW_TABS_COPY[tab],
        href: overviewHref({ tab, range }),
        current: tab === current,
      }))}
      prefetch={false}
      pending={<RangePending />}
    />
  );
}
