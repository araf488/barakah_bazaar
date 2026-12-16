import { ChevronLeft } from 'lucide-react';
import Link from 'next/link';

import type { AdminPromotion } from '../../../lib/admin/promotions/api';
import { PROMOTION_COPY } from '../../../lib/admin/promotions/copy';
import { describeDiscount, describeWindow } from '../../../lib/admin/promotions/format';
import { PROMOTION_PATHS } from '../../../lib/admin/promotions/query';
import { promotionState } from '../../../lib/admin/promotions/rules';
import { PromotionForm } from './PromotionForm';
import { PromotionStatePill } from './PromotionStatePill';

const BACK =
  '-ml-1 inline-flex min-h-11 items-center gap-1 text-sm font-medium text-subtle underline-offset-4 hover:text-brand hover:underline';

function Back() {
  return (
    <Link href={PROMOTION_PATHS.list} className={BACK}>
      <ChevronLeft aria-hidden="true" size={16} />
      {PROMOTION_COPY.back}
    </Link>
  );
}

/** One promo code: what it does and when, and its terms to edit. There is no delete; switch it off. */
export function PromotionEditView({ promotion, now }: { promotion: AdminPromotion; now: Date }) {
  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <div className="space-y-3">
        <Back />
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="font-display text-3xl font-semibold tracking-wide break-all text-ink">
            {promotion.code}
          </h1>
          <PromotionStatePill state={promotionState(promotion, now)} />
        </div>
        <p className="text-sm text-ink">{describeDiscount(promotion)}</p>
        <p className="text-sm text-subtle">{describeWindow(promotion)}</p>
      </div>
      <PromotionForm promotion={promotion} />
    </div>
  );
}

/** A blank promo code form. */
export function NewPromotionView() {
  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <div className="space-y-3">
        <Back />
        <h1 className="font-display text-3xl font-semibold text-ink">{PROMOTION_COPY.newTitle}</h1>
      </div>
      <PromotionForm />
    </div>
  );
}
