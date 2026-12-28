import {
  getProblems,
  getStockAlerts,
  getTodayBoard,
  getWaitingReviews,
} from '../../../lib/admin/dashboard/api';
import {
  PROBLEMS_COPY,
  QUEUE_COPY,
  REVIEWS_CARD_COPY,
  SLOTS_COPY,
  STOCK_COPY,
  TODAY_COPY,
} from '../../../lib/admin/dashboard/copy';
import { formatTime, formatToday } from '../../../lib/admin/dashboard/format';
import { canOpenOrders, canSee } from '../../../lib/admin/dashboard/rules';
import { fill } from '../../../lib/admin/plural';
import type { StaffRole } from '../../../lib/admin/roles';
import { DashboardSection } from './DashboardSection';
import { NewCustomersSection } from './NewCustomersCard';
import { ProblemsCard } from './ProblemsCard';
import { QueueCard } from './QueueCard';
import { ReviewsCard } from './ReviewsCard';
import { SlotsCard } from './SlotsCard';
import { StockCard } from './StockCard';

const SKELETON_ROWS = { slots: 4, queue: 6, problems: 3, reviews: 1, stock: 4 } as const;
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

/** "What do we do now": the parts of today's work that belong to this role, most urgent first. */
export function TodaySections({ role, now, retryHref }: TodayProps) {
  const seesBoard = canSee('today', role);
  const seesSide = canSee('problems', role) || canSee('reviews', role);
  // Whoever has the business half finds the newest customers there, beside the other customers.
  const seesNewest = canSee('newCustomers', role) && !canSee('customers', role);
  const beside = [seesBoard, seesSide, seesNewest].filter(Boolean).length > 1;

  return (
    <section aria-labelledby={TITLE_ID} className="space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <h2 id={TITLE_ID} className="font-display text-xl font-semibold text-ink">
          {TODAY_COPY.title}
        </h2>
        <p className="text-sm text-subtle">
          {fill(TODAY_COPY.updated, { date: formatToday(now), time: formatTime(now) })}
        </p>
      </div>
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
            {(board) => <SlotsCard slots={board.slots} />}
          </DashboardSection>
        ) : null}
        {seesSide ? <SideCards role={role} now={now} retryHref={retryHref} /> : null}
        {seesNewest ? <NewCustomersSection now={now} retryHref={retryHref} /> : null}
      </div>
      {seesBoard ? (
        <DashboardSection
          title={canOpenOrders(role) ? QUEUE_COPY.title : QUEUE_COPY.pickingTitle}
          what={QUEUE_COPY.what}
          load={getTodayBoard}
          retryHref={retryHref}
          skeletonRows={SKELETON_ROWS.queue}
        >
          {(board) => <QueueCard queue={board.queue} role={role} now={now} />}
        </DashboardSection>
      ) : null}
      {canSee('stock', role) ? (
        <DashboardSection
          title={STOCK_COPY.title}
          what={STOCK_COPY.what}
          load={getStockAlerts}
          retryHref={retryHref}
          skeletonRows={SKELETON_ROWS.stock}
        >
          {(stock) => <StockCard stock={stock} role={role} now={now} />}
        </DashboardSection>
      ) : null}
    </section>
  );
}
