import { formatPoysha } from '@barakah/ui';

import { DHAKA_TIME_ZONE } from '../../dates';
import type { AdminPromotion } from './api';
import { PROMOTIONS_COPY } from './copy';

// How a promo code's terms read in the list: what it takes off, when, and how often.

const LOCALE = 'en';

const fill = (template: string, values: Record<string, string | number>): string =>
  Object.entries(values).reduce(
    (text, [key, value]) => text.replace(`{${key}}`, String(value)),
    template,
  );

const money = (poysha: number): string => formatPoysha(poysha, LOCALE);

/** "20 Dec 2026, 9:00 am" in Dhaka time; the year matters, campaigns are planned ahead. */
export const formatPromotionMoment = (iso: string): string =>
  new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
    timeZone: DHAKA_TIME_ZONE,
  }).format(new Date(iso));

/** "25% off, up to ৳200.00, on baskets of ৳1,000.00 or more". */
export const describeDiscount = (promotion: AdminPromotion): string => {
  const parts: string[] = [];
  if (promotion.type === 'PERCENTAGE') {
    parts.push(fill(PROMOTIONS_COPY.percentOff, { value: promotion.value }));
  } else if (promotion.type === 'FIXED_AMOUNT') {
    parts.push(fill(PROMOTIONS_COPY.amountOff, { amount: money(promotion.value) }));
  } else {
    parts.push(PROMOTIONS_COPY.freeDelivery);
  }
  if (promotion.maxDiscountPoysha !== null) {
    parts.push(fill(PROMOTIONS_COPY.capped, { amount: money(promotion.maxDiscountPoysha) }));
  }
  if (promotion.minSubtotalPoysha > 0) {
    parts.push(fill(PROMOTIONS_COPY.minimum, { amount: money(promotion.minSubtotalPoysha) }));
  }
  return parts.join(', ');
};

export const describeWindow = (promotion: AdminPromotion): string => {
  const start = formatPromotionMoment(promotion.startsAt);
  return promotion.endsAt === null
    ? fill(PROMOTIONS_COPY.openEnded, { start })
    : fill(PROMOTIONS_COPY.window, { start, end: formatPromotionMoment(promotion.endsAt) });
};

/** "Limited to 500 uses · 1 per customer", or null when neither limit is set. */
export const describeLimits = (promotion: AdminPromotion): string | null => {
  const parts: string[] = [];
  if (promotion.usageLimit !== null) {
    parts.push(fill(PROMOTIONS_COPY.limits, { total: promotion.usageLimit }));
  }
  if (promotion.perCustomerLimit !== null) {
    parts.push(fill(PROMOTIONS_COPY.perCustomer, { count: promotion.perCustomerLimit }));
  }
  return parts.length > 0 ? parts.join(' · ') : null;
};
