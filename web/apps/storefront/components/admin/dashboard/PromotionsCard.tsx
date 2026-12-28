import Link from 'next/link';

import type { PromotionReport, TopPromotion } from '../../../lib/admin/dashboard/api';
import { PROMOTIONS_CARD_COPY, RANGE_COPY } from '../../../lib/admin/dashboard/copy';
import { formatTaka } from '../../../lib/admin/dashboard/format';
import { countLabel, fill } from '../../../lib/admin/plural';
import { PROMOTION_PATHS, promotionPath } from '../../../lib/admin/promotions/query';
import { QUIET_BUTTON } from '../fields';

/** "5 codes running, 2 ending within 7 days". */
const runningLine = ({ running, endingSoon }: PromotionReport): string => {
  if (running === 0) {
    return PROMOTIONS_CARD_COPY.noneRunning;
  }
  const line = countLabel(PROMOTIONS_CARD_COPY.running, running);
  return endingSoon === 0
    ? line
    : `${line}, ${fill(PROMOTIONS_CARD_COPY.endingSoon, { count: endingSoon })}`;
};

function CodeRow({ promotion }: { promotion: TopPromotion }) {
  return (
    <li>
      <Link
        href={promotionPath(promotion.promotionId)}
        className="group flex min-h-11 items-start justify-between gap-4 py-2.5 text-sm"
      >
        <span className="min-w-0">
          <span className="block font-mono font-semibold break-all text-ink underline-offset-4 group-hover:underline">
            {promotion.code}
          </span>
          <span className="block text-subtle">
            {countLabel(PROMOTIONS_CARD_COPY.orders, promotion.redemptions)}
          </span>
        </span>
        <span className="shrink-0 text-end tabular-nums">
          <span className="block font-semibold text-ink">{formatTaka(promotion.salesPoysha)}</span>
          <span className="block text-subtle">
            {fill(PROMOTIONS_CARD_COPY.discount, { amount: formatTaka(promotion.discountPoysha) })}
          </span>
        </span>
      </Link>
    </li>
  );
}

/** Which codes run, and what the used ones brought in and cost. */
export function PromotionsCard({ report }: { report: PromotionReport }) {
  return (
    <div className="space-y-3">
      <p className="text-sm font-semibold text-ink">{runningLine(report)}</p>
      {report.top.length === 0 ? (
        <p className="text-sm text-subtle">
          {fill(PROMOTIONS_CARD_COPY.empty, { during: RANGE_COPY[report.period.range].during })}
        </p>
      ) : (
        <>
          <p className="text-sm text-subtle">{PROMOTIONS_CARD_COPY.caption}</p>
          <ol className="divide-y divide-border">
            {report.top.map((promotion) => (
              <CodeRow key={promotion.promotionId} promotion={promotion} />
            ))}
          </ol>
        </>
      )}
      <Link href={PROMOTION_PATHS.list} className={QUIET_BUTTON}>
        {PROMOTIONS_CARD_COPY.viewAll}
      </Link>
    </div>
  );
}
