// The limits and shapes of a promo code, mirrored from the API's UpsertPromotionDto and
// PromotionConstants so the form refuses what the API would, before the round trip.

export const PROMOTION_TYPES = ['PERCENTAGE', 'FIXED_AMOUNT', 'FREE_DELIVERY'] as const;
export type PromotionType = (typeof PROMOTION_TYPES)[number];

export const PROMO_CODE_MAX_LENGTH = 32;
export const PROMO_NAME_MAX_LENGTH = 120;

/** A percentage discount is a whole percent in this range. */
export const PERCENT_MIN = 1;
export const PERCENT_MAX = 100;

/** The API's default page; promo codes are few, so one page usually holds them all. */
export const PROMOTIONS_PAGE_SIZE = 50;

/** Where a code is in its life, worked out from its switch and its dates. */
export const PROMOTION_STATES = ['RUNNING', 'SCHEDULED', 'ENDED', 'OFF'] as const;
export type PromotionState = (typeof PROMOTION_STATES)[number];

interface Schedule {
  isActive: boolean;
  startsAt: string;
  endsAt: string | null;
}

export const promotionState = (promotion: Schedule, now: Date): PromotionState => {
  if (!promotion.isActive) {
    return 'OFF';
  }
  if (Date.parse(promotion.startsAt) > now.getTime()) {
    return 'SCHEDULED';
  }
  if (promotion.endsAt !== null && Date.parse(promotion.endsAt) <= now.getTime()) {
    return 'ENDED';
  }
  return 'RUNNING';
};

// Dates are typed in Dhaka wall-clock time, whatever the browser's own zone. Bangladesh keeps
// one offset all year, so a fixed +06:00 is exact.
const DHAKA_OFFSET = '+06:00';
const DHAKA_OFFSET_MS = 6 * 60 * 60 * 1000;
const LOCAL_DATE_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;
const LOCAL_DATE_TIME_LENGTH = 16;

/** "2026-12-20T09:00" read as Dhaka time, as the instant the API stores; null if unreadable. */
export const dhakaInputToIso = (value: string): string | null => {
  if (!LOCAL_DATE_TIME.test(value)) {
    return null;
  }
  const instant = new Date(`${value}:00${DHAKA_OFFSET}`);
  return Number.isNaN(instant.getTime()) ? null : instant.toISOString();
};

/** A stored instant as a datetime-local value in Dhaka time. */
export const isoToDhakaInput = (iso: string): string =>
  new Date(Date.parse(iso) + DHAKA_OFFSET_MS).toISOString().slice(0, LOCAL_DATE_TIME_LENGTH);
