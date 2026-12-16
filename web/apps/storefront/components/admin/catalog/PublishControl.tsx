'use client';

import { useActionState } from 'react';

import { setPublishedAction } from '../../../lib/admin/catalog/actions';
import { PRODUCT_COPY } from '../../../lib/admin/catalog/copy';
import type { ListingStatus } from '../../../lib/admin/catalog/rules';
import { IDLE } from '../../../lib/admin/staffCall';
import { QUIET_BUTTON } from '../fields';
import { StaffNotice } from '../StaffNotice';

/**
 * Puts a product on sale or takes it off. Publishing needs an active variant; the button says
 * so up front rather than being refused.
 */
export function PublishControl({
  productId,
  status,
  activeVariants,
}: {
  productId: string;
  status: ListingStatus;
  activeVariants: number;
}) {
  const [state, action, pending] = useActionState(setPublishedAction, IDLE);
  const live = status === 'PUBLISHED' || status === 'SCHEDULED';
  const blocked = !live && activeVariants === 0;

  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="productId" value={productId} />
      <input type="hidden" name="publish" value={String(!live)} />
      {live ? (
        <button type="submit" disabled={pending} className={QUIET_BUTTON}>
          {PRODUCT_COPY.unpublish}
        </button>
      ) : (
        <button
          type="submit"
          disabled={pending || blocked}
          aria-describedby={blocked ? `${productId}-publish-hint` : undefined}
          className="inline-flex min-h-11 items-center rounded-xl bg-brand px-5 text-sm font-semibold text-white transition hover:bg-brand-light disabled:opacity-50"
        >
          {pending ? PRODUCT_COPY.publishing : PRODUCT_COPY.publish}
        </button>
      )}
      {blocked ? (
        <p id={`${productId}-publish-hint`} className="text-xs text-subtle">
          {PRODUCT_COPY.publishNeedsVariant}
        </p>
      ) : null}
      <StaffNotice state={state} done={live ? PRODUCT_COPY.unpublished : PRODUCT_COPY.published} />
    </form>
  );
}
