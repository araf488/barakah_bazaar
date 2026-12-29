import { CATALOG_PATHS, productPath } from '../catalog/query';
import { orderDetailPath } from '../orders/query';
import { countLabel, fill } from '../plural';
import { promotionPath } from '../promotions/query';
import { reviewsHref } from '../reviews/query';
import { hubPath, productStockPath } from '../stock/query';
import type { Activity } from './api';
import {
  ACTIVITY_LABELS,
  CATALOG_COPY,
  TARGET_LABELS,
  UNKNOWN_ACTIVITY,
  UNKNOWN_TARGET,
} from './copy';

const TARGET = '{target}';
/** Every action on a count, a level or a purchase cost, whatever table it was recorded in. */
const STOCK_ACTION = 'stock.';

/** What was done, cut where the target goes, so the target alone can be a link. */
export interface ActivityText {
  before: string;
  /** Absent when the sentence is whole without one: "signed in". */
  target?: { text: string; href: string | undefined };
  after: string;
}

/** The page where what was done can be seen. The portal has none for people, zones and slots. */
const targetHref = ({ action, targetType, targetId, targetLabel }: Activity) => {
  if (targetId === null || targetLabel === null) {
    return undefined;
  }
  switch (targetType) {
    case 'Order':
      return orderDetailPath(targetId);
    case 'Product':
      return action.startsWith(STOCK_ACTION) ? productStockPath(targetId) : productPath(targetId);
    case 'Warehouse':
      return hubPath(targetId);
    case 'Promotion':
      return promotionPath(targetId);
    case 'Category':
      return CATALOG_PATHS.categories;
    case 'Review':
      // One review has no page: the list it was moved to is where it is.
      return reviewsHref({
        filter: action === 'review.rejected' ? 'REJECTED' : 'PUBLISHED',
        page: 1,
      });
    default:
      return undefined;
  }
};

export const describeActivity = (activity: Activity): ActivityText => {
  const { action, targetType, targetLabel } = activity;
  const quantity = activity.quantity ?? 0;
  const sentence = fill(ACTIVITY_LABELS[action] ?? UNKNOWN_ACTIVITY, {
    action,
    units: countLabel(CATALOG_COPY.units, Math.abs(quantity)),
    change: quantity > 0 ? `+${quantity}` : quantity,
  });
  const [before = '', after] = sentence.split(TARGET);
  if (after === undefined) {
    return { before, after: '' };
  }
  const { named, unnamed } = TARGET_LABELS[targetType] ?? UNKNOWN_TARGET;
  return {
    before,
    target: {
      text: targetLabel === null ? unnamed : fill(named, { label: targetLabel }),
      href: targetHref(activity),
    },
    after,
  };
};
