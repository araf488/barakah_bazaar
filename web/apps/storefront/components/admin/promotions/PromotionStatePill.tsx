import { PROMOTION_STATE_LABELS } from '../../../lib/admin/promotions/copy';
import type { PromotionState } from '../../../lib/admin/promotions/rules';

/** Green taking orders, blue waiting for its start, grey past its end, red switched off. */
const TONE: Readonly<Record<PromotionState, string>> = {
  RUNNING: 'border-green-200 bg-green-50 text-green-800',
  SCHEDULED: 'border-blue-200 bg-blue-50 text-blue-800',
  ENDED: 'border-border bg-warm text-ink',
  OFF: 'border-red-200 bg-red-50 text-red-800',
};

export function PromotionStatePill({ state }: { state: PromotionState }) {
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap ${TONE[state]}`}
    >
      {PROMOTION_STATE_LABELS[state]}
    </span>
  );
}
