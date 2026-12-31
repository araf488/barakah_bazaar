import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import Link from 'next/link';

import type { Loaded } from '../../../lib/admin/orders/api';
import { countLabel } from '../../../lib/admin/plural';
import type { AdminPromotion, PromotionPage } from '../../../lib/admin/promotions/api';
import { PROMOTIONS_COPY } from '../../../lib/admin/promotions/copy';
import {
  describeDiscount,
  describeLimits,
  describeWindow,
} from '../../../lib/admin/promotions/format';
import {
  PROMOTION_PATHS,
  promotionPath,
  promotionsHref,
} from '../../../lib/admin/promotions/query';
import { promotionState } from '../../../lib/admin/promotions/rules';
import { QUIET_BUTTON } from '../fields';
import { PromotionStatePill } from './PromotionStatePill';

function PromotionRow({ promotion, now }: { promotion: AdminPromotion; now: Date }) {
  const limits = describeLimits(promotion);
  return (
    <li>
      <Link
        href={promotionPath(promotion.id)}
        className="grid min-h-11 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 rounded-xl border border-border bg-white px-4 py-3 transition-colors hover:border-brand md:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)_7rem]"
      >
        <span className="min-w-0">
          <span className="block truncate text-sm font-semibold tracking-wide text-ink">
            {promotion.code}
          </span>
          <span className="block truncate text-xs text-subtle">{promotion.nameEn}</span>
        </span>
        <span className="col-span-2 row-start-2 min-w-0 text-xs text-subtle md:col-span-1 md:row-start-auto">
          <span className="block font-medium text-ink">{describeDiscount(promotion)}</span>
          <span className="block">{describeWindow(promotion)}</span>
          {limits ? <span className="block">{limits}</span> : null}
          {promotion.isPublic ? <span className="block">{PROMOTIONS_COPY.shown}</span> : null}
        </span>
        <span className="col-start-2 row-start-1 justify-self-end md:col-start-auto md:row-start-auto">
          <PromotionStatePill state={promotionState(promotion, now)} />
        </span>
      </Link>
    </li>
  );
}

function Pagination({ page }: { page: PromotionPage }) {
  const pages = Math.ceil(page.total / page.pageSize);
  if (pages <= 1) {
    return null;
  }
  const label = PROMOTIONS_COPY.pageOf
    .replace('{page}', String(page.page))
    .replace('{pages}', String(pages));
  return (
    <nav aria-label={label} className="flex flex-wrap items-center justify-between gap-3">
      <p className="text-sm text-subtle">{label}</p>
      <div className="flex gap-2">
        {page.page > 1 ? (
          <Link href={promotionsHref(page.page - 1)} className={QUIET_BUTTON}>
            <ChevronLeft aria-hidden="true" size={16} />
            {PROMOTIONS_COPY.previous}
          </Link>
        ) : null}
        {page.page < pages ? (
          <Link href={promotionsHref(page.page + 1)} className={QUIET_BUTTON}>
            {PROMOTIONS_COPY.next}
            <ChevronRight aria-hidden="true" size={16} />
          </Link>
        ) : null}
      </div>
    </nav>
  );
}

function Results({
  page,
  result,
  now,
}: {
  page: number;
  result: Loaded<PromotionPage>;
  now: Date;
}) {
  if (!result.ok) {
    return (
      <div
        role="alert"
        className="rounded-2xl border border-border bg-white px-6 py-10 text-center text-sm text-ink"
      >
        <p>{PROMOTIONS_COPY.loadError}</p>
        <Link href={promotionsHref(page)} className={`${QUIET_BUTTON} mt-4`}>
          {PROMOTIONS_COPY.retry}
        </Link>
      </div>
    );
  }
  if (result.data.items.length === 0) {
    return (
      <p className="rounded-2xl border border-dashed border-border bg-white px-6 py-10 text-center text-sm text-subtle">
        {PROMOTIONS_COPY.empty}
      </p>
    );
  }
  return (
    <div className="space-y-4">
      <ul className="space-y-1.5">
        {result.data.items.map((promotion) => (
          <PromotionRow key={promotion.id} promotion={promotion} now={now} />
        ))}
      </ul>
      <Pagination page={result.data} />
    </div>
  );
}

/** Every promo code, newest first, each with its terms and where it is in its life. */
export function PromotionsView({
  page,
  result,
  now,
}: {
  page: number;
  result: Loaded<PromotionPage>;
  now: Date;
}) {
  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-baseline gap-x-3">
          <h1 className="font-display text-3xl font-semibold text-ink">{PROMOTIONS_COPY.title}</h1>
          {result.ok ? (
            <p className="text-sm text-subtle">
              {countLabel(PROMOTIONS_COPY.count, result.data.total)}
            </p>
          ) : null}
        </div>
        <Link
          href={PROMOTION_PATHS.create}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-brand px-5 text-sm font-semibold text-white transition hover:bg-brand-light"
        >
          <Plus aria-hidden="true" size={16} />
          {PROMOTIONS_COPY.newPromotion}
        </Link>
      </div>
      <Results page={page} result={result} now={now} />
    </div>
  );
}
