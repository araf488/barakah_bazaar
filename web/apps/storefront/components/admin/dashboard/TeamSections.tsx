import { type ReactNode, Suspense } from 'react';

import { getActivity, getStaffReport, type StaffReport } from '../../../lib/admin/dashboard/api';
import {
  ACTIVITY_COPY,
  OVERVIEW_TABS_COPY,
  SECURITY_COPY,
  SPEED_COPY,
  TAB_CAPTIONS,
  TEAM_NOW_COPY,
} from '../../../lib/admin/dashboard/copy';
import {
  type DashboardRange,
  FEED_ID,
  FEED_TAB,
  type FeedQuery,
  overviewHref,
} from '../../../lib/admin/dashboard/query';
import { ActivityFeed, ActivityFilters } from './ActivityFeed';
import { DashboardSection } from './DashboardSection';
import { OrderSpeedCard } from './OrderSpeedCard';
import { OverviewHeading } from './OverviewHeading';
import { RangePicker } from './RangePicker';
import { SectionError } from './SectionError';
import { SectionSkeleton } from './SectionSkeleton';
import { SecurityCard } from './SecurityCard';
import { TeamNowCard } from './TeamNowCard';

const TEAM_TITLE_ID = 'team-title';
const ACTIVITY_TITLE_ID = 'activity-title';
const SKELETON_ROWS = { team: 4, speed: 4, security: 6, filters: 2, feed: 10 } as const;
/** The API's answer to a cursor it never gave: the same address would only fail again. */
const BAD_REQUEST = 400;

interface ActivityProps {
  range: DashboardRange;
  feed: FeedQuery;
  now: Date;
}

async function Filters({ range, feed }: Omit<ActivityProps, 'now'>) {
  const report = await getStaffReport(range);
  return <ActivityFilters team={report.ok ? report.data.team : []} range={range} feed={feed} />;
}

async function Entries({ range, feed, now }: ActivityProps) {
  const result = await getActivity(feed);
  if (result.ok) {
    return <ActivityFeed page={result.data} range={range} feed={feed} now={now} />;
  }
  const again = result.status === BAD_REQUEST ? { ...feed, cursor: undefined } : feed;
  const retryHref = overviewHref({ tab: FEED_TAB, range, feed: again });
  return <SectionError what={ACTIVITY_COPY.what} retryHref={retryHref} />;
}

/** "Who did what", for the owner: every change staff made, narrowed to a person or a kind. */
export function ActivitySection(props: ActivityProps) {
  return (
    <section id={FEED_ID} aria-labelledby={ACTIVITY_TITLE_ID} className="scroll-mt-4 space-y-4">
      <OverviewHeading
        id={ACTIVITY_TITLE_ID}
        title={OVERVIEW_TABS_COPY.activity}
        caption={TAB_CAPTIONS.activity}
      />
      <div className="rounded-2xl border border-border bg-white p-4 sm:p-5">
        <Suspense fallback={<SectionSkeleton rows={SKELETON_ROWS.filters} />}>
          <Filters range={props.range} feed={props.feed} />
        </Suspense>
        <div className="mt-4">
          <Suspense fallback={<SectionSkeleton rows={SKELETON_ROWS.feed} />}>
            <Entries {...props} />
          </Suspense>
        </div>
      </div>
    </section>
  );
}

/** "What is the team doing", for the owner: people, pace and sign-ins. */
export function TeamSection({ range, now }: Omit<ActivityProps, 'feed'>) {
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
      retryHref={overviewHref({ tab: 'team', range })}
      skeletonRows={skeletonRows}
    >
      {children}
    </DashboardSection>
  );

  return (
    <section aria-labelledby={TEAM_TITLE_ID} className="space-y-4">
      <OverviewHeading
        id={TEAM_TITLE_ID}
        title={OVERVIEW_TABS_COPY.team}
        caption={TAB_CAPTIONS.team}
      >
        <RangePicker tab="team" range={range} />
      </OverviewHeading>
      <div className="grid items-start gap-4 lg:grid-cols-2">
        {card(TEAM_NOW_COPY.title, TEAM_NOW_COPY.what, SKELETON_ROWS.team, ({ team }) => (
          <TeamNowCard team={team} range={range} now={now} />
        ))}
        <div className="min-w-0 space-y-4">
          {card(SPEED_COPY.title, SPEED_COPY.what, SKELETON_ROWS.speed, (report) => (
            <OrderSpeedCard report={report} />
          ))}
          {card(SECURITY_COPY.title, SECURITY_COPY.what, SKELETON_ROWS.security, ({ security }) => (
            <SecurityCard security={security} range={range} />
          ))}
        </div>
      </div>
    </section>
  );
}
