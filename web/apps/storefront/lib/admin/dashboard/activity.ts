import { CATALOG_PATHS, productPath } from '../catalog/query';
import { customerPath } from '../customers/query';
import { slotPath, zonePath } from '../delivery/query';
import { orderDetailPath } from '../orders/query';
import { countLabel, fill } from '../plural';
import { promotionPath } from '../promotions/query';
import { reviewsHref } from '../reviews/query';
import { INVITATIONS_PATH, staffMemberPath } from '../staff/query';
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

/** What a sentence needs: an entry of the feed, or of the audit log. */
export type Described = Pick<Activity, 'action' | 'targetType' | 'targetId' | 'targetLabel'> &
  Partial<Pick<Activity, 'quantity'>>;

/** What was done, cut where the target goes, so the target alone can be a link. */
export interface ActivityText {
  before: string;
  /** Absent when the sentence is whole without one: "signed in". */
  target?: { text: string; href: string | undefined };
  after: string;
}

/** The page of each kind of record that has one of its own. A user is staff, a customer is not. */
const PAGES: Readonly<Record<string, (id: string) => string>> = {
  Customer: customerPath,
  DeliverySlot: slotPath,
  DeliveryZone: zonePath,
  Order: orderDetailPath,
  Promotion: promotionPath,
  User: staffMemberPath,
  Warehouse: hubPath,
};

/** The page where what was done can be seen. */
const targetHref = ({ action, targetType, targetId, targetLabel }: Described) => {
  if (targetId === null || targetLabel === null) {
    return undefined;
  }
  switch (targetType) {
    case 'Product':
      return action.startsWith(STOCK_ACTION) ? productStockPath(targetId) : productPath(targetId);
    case 'Category':
      return CATALOG_PATHS.categories;
    case 'StaffInvitation':
      return INVITATIONS_PATH;
    case 'Review':
      // One review has no page: the list it was moved to is where it is.
      return reviewsHref({
        filter: action === 'review.rejected' ? 'REJECTED' : 'PUBLISHED',
        page: 1,
      });
    default:
      return PAGES[targetType]?.(targetId);
  }
};

export const describeActivity = (activity: Described): ActivityText => {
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
