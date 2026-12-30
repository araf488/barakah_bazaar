import type { Metadata } from 'next';

import { displayNameOf } from '../../../components/admin/AdminShell';
import { AutoRefresh } from '../../../components/admin/dashboard/AutoRefresh';
import {
  CustomersSection,
  ProductsSection,
  ProfitSection,
  SalesSection,
} from '../../../components/admin/dashboard/BusinessSections';
import { GlanceSection } from '../../../components/admin/dashboard/GlanceSection';
import { OverviewTabs } from '../../../components/admin/dashboard/OverviewTabs';
import { QueueSection } from '../../../components/admin/dashboard/QueueSection';
import { StockSection } from '../../../components/admin/dashboard/StockSection';
import { ActivitySection, TeamSection } from '../../../components/admin/dashboard/TeamSections';
import { TodaySections } from '../../../components/admin/dashboard/TodaySections';
import { OVERVIEW_COPY } from '../../../lib/admin/copy';
import { UPDATED_COPY } from '../../../lib/admin/dashboard/copy';
import { formatTime, formatToday } from '../../../lib/admin/dashboard/format';
import {
  type DashboardParams,
  type DashboardRange,
  type FeedQuery,
  overviewHref,
  type OverviewTab,
  parseFeed,
  parseRange,
  parseTab,
} from '../../../lib/admin/dashboard/query';
import { SAMPLE_TAB } from '../../../lib/admin/dashboard/sample';
import { openTab } from '../../../lib/admin/dashboard/rules';
import { fill } from '../../../lib/admin/plural';
import { ROLE_LABELS, type StaffRole } from '../../../lib/admin/roles';
import { requireStaff } from '../../../lib/admin/session';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = { title: OVERVIEW_COPY.title };

interface OpenTabProps {
  tab: OverviewTab;
  role: StaffRole;
  range: DashboardRange;
  feed: FeedQuery;
  now: Date;
}

/** Only the open tab is drawn, so only its data is asked for. */
function OpenTab({ tab, role, range, feed, now }: OpenTabProps) {
  const retryHref = overviewHref({ tab, range, feed });
  switch (tab) {
    case 'glance':
      return <GlanceSection role={role} now={now} />;
    case 'today':
      return <TodaySections role={role} now={now} retryHref={retryHref} />;
    case 'queue':
      return <QueueSection role={role} now={now} retryHref={retryHref} />;
    case 'stock':
      return <StockSection now={now} retryHref={retryHref} />;
    case 'sales':
      return <SalesSection range={range} retryHref={retryHref} />;
    case 'profit':
      return <ProfitSection range={range} retryHref={retryHref} />;
    case 'products':
      return <ProductsSection range={range} retryHref={retryHref} />;
    case 'customers':
      return <CustomersSection role={role} range={range} now={now} retryHref={retryHref} />;
    case 'team':
      return <TeamSection range={range} now={now} />;
    case 'activity':
      return <ActivitySection range={range} feed={feed} now={now} />;
  }
}

/** The landing page after sign-in: the dashboard's tabs that belong to this role, one open. */
export default async function AdminOverviewPage({
  searchParams,
}: {
  searchParams: Promise<DashboardParams>;
}) {
  const params = await searchParams;
  const asked = parseTab(params);
  const range = parseRange(params);
  const feed = parseFeed(params);
  const user = await requireStaff(overviewHref({ tab: asked, range, feed }));
  const tab = openTab(asked, user.role);
  const now = new Date();

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-1">
        <div className="min-w-0">
          <h1 className="font-display text-3xl font-semibold break-words text-ink">
            {OVERVIEW_COPY.greeting.replace('{name}', displayNameOf(user))}
          </h1>
          <p className="mt-1 text-sm break-words text-subtle">
            {ROLE_LABELS[user.role]}, {user.email}
          </p>
        </div>
        <p className="text-sm text-subtle">
          {tab === SAMPLE_TAB
            ? formatToday(now)
            : fill(UPDATED_COPY, { date: formatToday(now), time: formatTime(now) })}
        </p>
      </div>
      <OverviewTabs role={user.role} current={tab} range={range} />
      <OpenTab tab={tab} role={user.role} range={range} feed={feed} now={now} />
      <AutoRefresh />
    </div>
  );
}
