import { getProblems, getTodayBoard, getWaitingReviews } from '../../../lib/admin/dashboard/api';
import {
  OVERVIEW_TABS_COPY,
  PROBLEMS_COPY,
  REVIEWS_CARD_COPY,
  SLOTS_COPY,
  TAB_CAPTIONS,
} from '../../../lib/admin/dashboard/copy';
import { canSee } from '../../../lib/admin/dashboard/rules';
import type { StaffRole } from '../../../lib/admin/roles';
import { DashboardSection } from './DashboardSection';
import { NewCustomersSection } from './NewCustomersCard';
import { OverviewHeading } from './OverviewHeading';
import { ProblemsCard } from './ProblemsCard';
import { ReviewsCard } from './ReviewsCard';
import { SlotsCard } from './SlotsCard';

const SKELETON_ROWS = { slots: 4, problems: 3, reviews: 1 } as const;
const TITLE_ID = 'today-title';

interface TodayProps {
  role: StaffRole;
  now: Date;
  /** This page's address, for a failed card to draw it again. */
  retryHref: string;
}

/** Problems and waiting reviews, whichever this role has, stacked beside the slots. */
function SideCards({ role, now, retryHref }: TodayProps) {
  return (
    <div className="min-w-0 space-y-4">
      {canSee('problems', role) ? (
        <DashboardSection
          title={PROBLEMS_COPY.title}
          what={PROBLEMS_COPY.what}
          load={getProblems}
          retryHref={retryHref}
          skeletonRows={SKELETON_ROWS.problems}
        >
          {(problems) => <ProblemsCard problems={problems} role={role} />}
        </DashboardSection>
      ) : null}
      {canSee('reviews', role) ? (
        <DashboardSection
          title={REVIEWS_CARD_COPY.title}
          what={REVIEWS_CARD_COPY.what}
          load={getWaitingReviews}
          retryHref={retryHref}
          skeletonRows={SKELETON_ROWS.reviews}
        >
          {(reviews) => <ReviewsCard reviews={reviews} now={now} />}
        </DashboardSection>
      ) : null}
    </div>
  );
}

/** "What do we do now": how the day stands, in the parts that belong to this role. */
export function TodaySections({ role, now, retryHref }: TodayProps) {
  const seesBoard = canSee('today', role);
  const seesSide = canSee('problems', role) || canSee('reviews', role);
  // Whoever has the customers tab finds the newest there, beside the other customers.
  const seesNewest = canSee('newCustomers', role) && !canSee('customers', role);
  const beside = [seesBoard, seesSide, seesNewest].filter(Boolean).length > 1;

  return (
    <section aria-labelledby={TITLE_ID} className="space-y-4">
      <OverviewHeading
        id={TITLE_ID}
        title={OVERVIEW_TABS_COPY.today}
        caption={TAB_CAPTIONS.today}
      />
      <div
        className={`grid gap-4 ${beside ? 'lg:grid-cols-2' : ''} ${seesNewest ? 'items-start' : ''}`}
      >
        {seesBoard ? (
          <DashboardSection
            title={SLOTS_COPY.title}
            what={SLOTS_COPY.what}
            load={getTodayBoard}
            retryHref={retryHref}
            skeletonRows={SKELETON_ROWS.slots}
          >
            {(board) => <SlotsCard slots={board.slots} role={role} />}
          </DashboardSection>
        ) : null}
        {seesSide ? <SideCards role={role} now={now} retryHref={retryHref} /> : null}
        {seesNewest ? <NewCustomersSection now={now} retryHref={retryHref} /> : null}
      </div>
    </section>
  );
}
