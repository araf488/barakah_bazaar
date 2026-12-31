import type { PromotionState, PromotionType } from './rules';

// The words of the promo code screens. English only, like the rest of the portal.

export const PROMOTION_TYPE_LABELS: Readonly<Record<PromotionType, string>> = {
  PERCENTAGE: 'Percentage off',
  FIXED_AMOUNT: 'Fixed amount off',
  FREE_DELIVERY: 'Free delivery',
};

export const PROMOTION_STATE_LABELS: Readonly<Record<PromotionState, string>> = {
  RUNNING: 'Running',
  SCHEDULED: 'Scheduled',
  ENDED: 'Ended',
  OFF: 'Switched off',
};

export const PROMOTION_FORM_ERRORS = {
  invalid: 'Something in the form is not right. Reload the page and try again.',
  code: 'Enter the promo code.',
  nameEn: 'Enter the English name.',
  tooLong: '{field} is too long: keep it to {max} characters.',
  percent: 'A percentage discount must be a whole number between 1 and 100.',
  amount: 'Enter the discount in taka, such as 100 or 99.50.',
  minSubtotal: 'Enter the minimum basket in taka, or leave it empty for no minimum.',
  maxDiscount: 'Enter the most a customer can save in taka, or leave it empty for no cap.',
  startsAt: 'Enter the date and time the code starts.',
  endsAt: 'Enter a full end date and time, or leave both empty for no end.',
  endBeforeStart: 'The end date must be after the start date.',
  wholeNumber: '{field} must be a whole number of 1 or more, or empty for no limit.',
} as const;

export const PROMOTIONS_COPY = {
  title: 'Promotions',
  count: { one: '{count} promo code', other: '{count} promo codes' },
  newPromotion: 'New promo code',
  loadError: 'The promo codes could not be loaded. Try again in a moment.',
  retry: 'Try again',
  empty: 'No promo codes yet. Create one to offer a discount at checkout.',
  pageOf: 'Page {page} of {pages}',
  previous: 'Previous',
  next: 'Next',
  percentOff: '{value}% off',
  amountOff: '{amount} off',
  freeDelivery: 'Free delivery',
  capped: 'up to {amount}',
  minimum: 'on baskets of {amount} or more',
  window: '{start} to {end}',
  openEnded: 'From {start}, no end date',
  limits: 'Limited to {total} uses',
  perCustomer: '{count} per customer',
  shown: 'Shown on the shop',
} as const;

export const PROMOTION_COPY = {
  newTitle: 'New promo code',
  back: 'All promo codes',
  loadError: 'This promo code could not be loaded. Try again in a moment.',
  detailsHeading: 'Code and name',
  discountHeading: 'Discount',
  windowHeading: 'When it runs',
  limitsHeading: 'Limits',
  code: 'Code',
  codeHint:
    'Customers type this at checkout. Saved in capitals: eid25 and EID25 are the same code.',
  nameEn: 'Name (English)',
  nameBn: 'Name (Bangla, optional)',
  type: 'Type',
  percent: 'Percent off',
  percentHint: 'A whole number from 1 to 100.',
  amount: 'Amount off (৳)',
  freeDeliveryNote:
    'Free delivery takes the delivery fee off the order. There is no amount to set.',
  maxDiscount: 'Most a customer can save (৳, optional)',
  maxDiscountHint: 'Leave empty for no cap. Without one, a large basket gets the full percentage.',
  minSubtotal: 'Minimum basket (৳, optional)',
  startsAt: 'Starts',
  endsAt: 'Ends (optional)',
  timeHint: 'Dhaka time.',
  usageLimit: 'Total uses (optional)',
  perCustomerLimit: 'Uses per customer (optional)',
  limitHint: 'Leave empty for no limit.',
  isActive: 'Switched on',
  isActiveHint: 'A switched-off code is refused at checkout, whatever its dates.',
  isPublic: 'Show to everyone',
  isPublicHint:
    'Lists the code on the home and offers pages while it runs. Leave it off for a code meant for some customers only.',
  create: 'Create promo code',
  creating: 'Creating…',
  save: 'Save changes',
  saving: 'Saving…',
  saved: 'Promo code saved.',
} as const;
