import type { Metadata } from 'next';

import { displayNameOf } from '../../../components/admin/AdminShell';
import { AutoRefresh } from '../../../components/admin/dashboard/AutoRefresh';
import { BusinessSections } from '../../../components/admin/dashboard/BusinessSections';
import { TeamSections } from '../../../components/admin/dashboard/TeamSections';
import { TodaySections } from '../../../components/admin/dashboard/TodaySections';
import { OVERVIEW_COPY } from '../../../lib/admin/copy';
import {
  type DashboardParams,
  overviewHref,
  parseFeed,
  parseRange,
} from '../../../lib/admin/dashboard/query';
import { canSee } from '../../../lib/admin/dashboard/rules';
import { ROLE_LABELS } from '../../../lib/admin/roles';
import { requireStaff } from '../../../lib/admin/session';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = { title: OVERVIEW_COPY.title };

/** The landing page after sign-in: the parts of the dashboard that belong to this role. */
export default async function AdminOverviewPage({
  searchParams,
}: {
  searchParams: Promise<DashboardParams>;
}) {
  const params = await searchParams;
  const range = parseRange(params);
  const feed = parseFeed(params);
  const here = overviewHref(range, feed);
  const user = await requireStaff(here);
  const now = new Date();

  return (
    <div className="mx-auto max-w-6xl space-y-8 px-4 py-8 sm:px-6 lg:px-8">
      <div>
        <h1 className="font-display text-3xl font-semibold break-words text-ink">
          {OVERVIEW_COPY.greeting.replace('{name}', displayNameOf(user))}
        </h1>
        <p className="mt-1 text-sm break-words text-subtle">
          {ROLE_LABELS[user.role]}, {user.email}
        </p>
      </div>
      <TodaySections role={user.role} now={now} retryHref={here} />
      {canSee('sales', user.role) ? (
        <BusinessSections role={user.role} range={range} feed={feed} now={now} retryHref={here} />
      ) : null}
      {canSee('staff', user.role) ? <TeamSections range={range} feed={feed} now={now} /> : null}
      <AutoRefresh />
    </div>
  );
}
