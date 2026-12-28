import { type ReactNode, Suspense } from 'react';

import { getActivity, getStaffReport, type StaffReport } from '../../../lib/admin/dashboard/api';
import {
  ACTIVITY_COPY,
  SECURITY_COPY,
  SPEED_COPY,
  TEAM_COPY,
  TEAM_NOW_COPY,
} from '../../../lib/admin/dashboard/copy';
import {
  type DashboardRange,
  FEED_ID,
  type FeedQuery,
  overviewHref,
} from '../../../lib/admin/dashboard/query';
import { ActivityFeed, ActivityFilters } from './ActivityFeed';
import { DashboardCard } from './DashboardCard';
import { DashboardSection } from './DashboardSection';
import { OrderSpeedCard } from './OrderSpeedCard';
import { SectionError } from './SectionError';
import { SectionSkeleton } from './SectionSkeleton';
import { SecurityCard } from './SecurityCard';
import { TeamNowCard } from './TeamNowCard';

const TITLE_ID = 'team-title';
const SKELETON_ROWS = { team: 4, speed: 4, security: 6, filters: 2, feed: 10 } as const;
/** The API's answer to a cursor it never gave: the same address would only fail again. */
const BAD_REQUEST = 400;

interface TeamProps {
  range: DashboardRange;
  feed: FeedQuery;
  now: Date;
}

async function Filters({ range, feed }: Omit<TeamProps, 'now'>) {
  const report = await getStaffReport(range);
  return <ActivityFilters team={report.ok ? report.data.team : []} range={range} feed={feed} />;
}

async function Entries({ range, feed, now }: TeamProps) {
  const result = await getActivity(feed);
  if (result.ok) {
    return <ActivityFeed page={result.data} range={range} feed={feed} now={now} />;
  }
  const again = result.status === BAD_REQUEST ? { ...feed, cursor: undefined } : feed;
  return <SectionError what={ACTIVITY_COPY.what} retryHref={overviewHref(range, again)} />;
}

function ActivityCard(props: TeamProps) {
  return (
    <div id={FEED_ID} className="min-w-0 scroll-mt-4">
      <DashboardCard title={ACTIVITY_COPY.title}>
        <Suspense fallback={<SectionSkeleton rows={SKELETON_ROWS.filters} />}>
          <Filters range={props.range} feed={props.feed} />
        </Suspense>
        <div className="mt-4">
          <Suspense fallback={<SectionSkeleton rows={SKELETON_ROWS.feed} />}>
            <Entries {...props} />
          </Suspense>
        </div>
      </DashboardCard>
    </div>
  );
}

/** "What is the team doing", for the owner: people, pace and sign-ins beside the activity feed. */
export function TeamSections({ range, feed, now }: TeamProps) {
  const card = (
    title: string,
    what: string,
    skeletonRows: number,
    children: (report: StaffReport) => ReactNode,
  ) => (
    <DashboardSection
      title={title}
      what={what}
      load={() => getStaffReport(range)}
      retryHref={overviewHref(range, feed)}
      skeletonRows={skeletonRows}
    >
      {children}
    </DashboardSection>
  );

  return (
    <section aria-labelledby={TITLE_ID} className="space-y-4">
      <div>
        <h2 id={TITLE_ID} className="font-display text-xl font-semibold text-ink">
          {TEAM_COPY.title}
        </h2>
        <p className="text-sm text-subtle">{TEAM_COPY.caption}</p>
      </div>
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <div className="min-w-0 space-y-4">
          {card(TEAM_NOW_COPY.title, TEAM_COPY.what, SKELETON_ROWS.team, ({ team }) => (
            <TeamNowCard team={team} range={range} now={now} />
          ))}
          {card(SPEED_COPY.title, SPEED_COPY.what, SKELETON_ROWS.speed, (report) => (
            <OrderSpeedCard report={report} />
          ))}
          {card(SECURITY_COPY.title, SECURITY_COPY.what, SKELETON_ROWS.security, ({ security }) => (
            <SecurityCard security={security} range={range} />
          ))}
        </div>
        <ActivityCard range={range} feed={feed} now={now} />
      </div>
    </section>
  );
}
