import { getTodayBoard } from '../../../lib/admin/dashboard/api';
import { OVERVIEW_TABS_COPY, QUEUE_COPY, TAB_CAPTIONS } from '../../../lib/admin/dashboard/copy';
import { canOpenOrders } from '../../../lib/admin/dashboard/rules';
import type { StaffRole } from '../../../lib/admin/roles';
import { DashboardSection } from './DashboardSection';
import { OverviewHeading } from './OverviewHeading';
import { QueueCard } from './QueueCard';

const TITLE_ID = 'queue-title';
const SKELETON_ROWS = 10;

interface QueueProps {
  role: StaffRole;
  now: Date;
  /** This page's address, for a failed card to draw it again. */
  retryHref: string;
}

/** "Which order goes out next"; to the warehouse, the same orders are a picking list. */
export function QueueSection({ role, now, retryHref }: QueueProps) {
  return (
    <section aria-labelledby={TITLE_ID} className="space-y-4">
      <OverviewHeading
        id={TITLE_ID}
        title={OVERVIEW_TABS_COPY.queue}
        caption={TAB_CAPTIONS.queue}
      />
      <DashboardSection
        title={canOpenOrders(role) ? QUEUE_COPY.title : QUEUE_COPY.pickingTitle}
        what={QUEUE_COPY.what}
        load={getTodayBoard}
        retryHref={retryHref}
        skeletonRows={SKELETON_ROWS}
      >
        {(board) => <QueueCard queue={board.queue} role={role} now={now} />}
      </DashboardSection>
    </section>
  );
}
