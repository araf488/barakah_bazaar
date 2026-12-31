import { takaToPoysha } from '../orders/rules';
import type { PromotionInput } from './api';
import { PROMOTION_FORM_ERRORS } from './copy';
import {
  dhakaInputToIso,
  PERCENT_MAX,
  PERCENT_MIN,
  PROMO_CODE_MAX_LENGTH,
  PROMO_NAME_MAX_LENGTH,
  PROMOTION_TYPES,
  type PromotionType,
} from './rules';

// Reading the promo code form: every check the API makes that the form can make first, in the
// order the fields appear, so the first problem named is the first one on screen.

export type Parsed<T> = { ok: true; input: T } | { ok: false; message: string };

const text = (form: FormData, name: string): string => String(form.get(name) ?? '').trim();

const fill = (template: string, values: Record<string, string | number>): string =>
  Object.entries(values).reduce(
    (out, [key, value]) => out.replace(`{${key}}`, String(value)),
    template,
  );

const tooLong = (value: string, max: number, field: string): string | null =>
  value.length > max ? fill(PROMOTION_FORM_ERRORS.tooLong, { field, max }) : null;

const WHOLE = /^\d+$/;

/** An optional whole number of 1 or more: null when empty, NaN when not one. */
const optionalLimit = (value: string): number | null => {
  if (!value) {
    return null;
  }
  return WHOLE.test(value) && Number(value) >= 1 ? Number(value) : Number.NaN;
};

/** Optional taka as poysha of at least `min`: null when empty, NaN when unreadable or too small. */
const optionalTaka = (value: string, min: number): number | null => {
  if (!value) {
    return null;
  }
  const poysha = takaToPoysha(value);
  return poysha !== null && poysha >= min ? poysha : Number.NaN;
};

type Step<T> = { ok: true; value: T } | { ok: false; message: string };

/** The discount's value as the API wants it: whole percent, poysha, or 0 for free delivery. */
const readValue = (type: PromotionType, form: FormData): Step<number> => {
  if (type === 'FREE_DELIVERY') {
    return { ok: true, value: 0 };
  }
  if (type === 'PERCENTAGE') {
    const raw = text(form, 'percent');
    const percent = Number(raw);
    return WHOLE.test(raw) && percent >= PERCENT_MIN && percent <= PERCENT_MAX
      ? { ok: true, value: percent }
      : { ok: false, message: PROMOTION_FORM_ERRORS.percent };
  }
  const poysha = optionalTaka(text(form, 'amount'), 1);
  return poysha === null || Number.isNaN(poysha)
    ? { ok: false, message: PROMOTION_FORM_ERRORS.amount }
    : { ok: true, value: poysha };
};

/** Start and end; an end is optional but, when given, must come after the start. */
const readWindow = (form: FormData): Step<{ startsAt: string; endsAt: string | null }> => {
  const startsAt = dhakaInputToIso(text(form, 'startsAt'));
  if (!startsAt) {
    return { ok: false, message: PROMOTION_FORM_ERRORS.startsAt };
  }
  const rawEnd = text(form, 'endsAt');
  const endsAt = rawEnd ? dhakaInputToIso(rawEnd) : null;
  if (rawEnd && !endsAt) {
    return { ok: false, message: PROMOTION_FORM_ERRORS.endsAt };
  }
  if (endsAt && Date.parse(endsAt) <= Date.parse(startsAt)) {
    return { ok: false, message: PROMOTION_FORM_ERRORS.endBeforeStart };
  }
  return { ok: true, value: { startsAt, endsAt } };
};

const namesError = (code: string, nameEn: string, nameBn: string): string | null => {
  if (!code) {
    return PROMOTION_FORM_ERRORS.code;
  }
  if (!nameEn) {
    return PROMOTION_FORM_ERRORS.nameEn;
  }
  return (
    tooLong(code, PROMO_CODE_MAX_LENGTH, 'The code') ??
    tooLong(nameEn, PROMO_NAME_MAX_LENGTH, 'The English name') ??
    tooLong(nameBn, PROMO_NAME_MAX_LENGTH, 'The Bangla name')
  );
};

/** Minimum basket, the cap (percentage only) and the two use limits. */
const readExtras = (
  type: PromotionType,
  form: FormData,
): Step<
  Pick<
    PromotionInput,
    'minSubtotalPoysha' | 'maxDiscountPoysha' | 'usageLimit' | 'perCustomerLimit'
  >
> => {
  const minSubtotal = optionalTaka(text(form, 'minSubtotal'), 0);
  if (Number.isNaN(minSubtotal)) {
    return { ok: false, message: PROMOTION_FORM_ERRORS.minSubtotal };
  }
  // The cap field only shows for a percentage; the API refuses a cap on anything else.
  const maxDiscount = type === 'PERCENTAGE' ? optionalTaka(text(form, 'maxDiscount'), 1) : null;
  if (Number.isNaN(maxDiscount)) {
    return { ok: false, message: PROMOTION_FORM_ERRORS.maxDiscount };
  }
  const usageLimit = optionalLimit(text(form, 'usageLimit'));
  const perCustomerLimit = optionalLimit(text(form, 'perCustomerLimit'));
  const badLimit = Number.isNaN(usageLimit) ? 'Total uses' : null;
  const badPerCustomer = Number.isNaN(perCustomerLimit) ? 'Uses per customer' : null;
  const field = badLimit ?? badPerCustomer;
  if (field) {
    return { ok: false, message: fill(PROMOTION_FORM_ERRORS.wholeNumber, { field }) };
  }
  return {
    ok: true,
    value: {
      minSubtotalPoysha: minSubtotal ?? 0,
      maxDiscountPoysha: maxDiscount,
      usageLimit,
      perCustomerLimit,
    },
  };
};

/** The promo code form, for create and edit alike. */
export const parsePromotionForm = (form: FormData): Parsed<PromotionInput> => {
  const type = text(form, 'type') as PromotionType;
  if (!PROMOTION_TYPES.includes(type)) {
    return { ok: false, message: PROMOTION_FORM_ERRORS.invalid };
  }
  const code = text(form, 'code');
  const nameEn = text(form, 'nameEn');
  const nameBn = text(form, 'nameBn');
  const named = namesError(code, nameEn, nameBn);
  if (named) {
    return { ok: false, message: named };
  }
  const value = readValue(type, form);
  if (!value.ok) {
    return value;
  }
  const extras = readExtras(type, form);
  if (!extras.ok) {
    return extras;
  }
  const dates = readWindow(form);
  if (!dates.ok) {
    return dates;
  }
  return {
    ok: true,
    input: {
      code: code.toUpperCase(),
      nameEn,
      nameBn: nameBn || null,
      type,
      value: value.value,
      ...extras.value,
      ...dates.value,
      isActive: form.get('isActive') === 'on',
      isPublic: form.get('isPublic') === 'on',
    },
  };
};
