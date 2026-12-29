import { takaToPoysha } from '../orders/rules';
import type { AdjustmentInput, ReceiptInput, WriteOffInput } from './api';
import { STOCK_FORM_ERRORS } from './copy';
import {
  COUNT_CHANGE_KEYS,
  COUNT_CHANGES,
  type CountChange,
  expiryDateToIso,
  LOT_MAX_LENGTH,
  MAX_LOW_LEVEL,
  MAX_QUANTITY,
  MAX_UNIT_COST_POYSHA,
  STOCK_NOTE_MAX_LENGTH,
  WRITE_OFF_REASONS,
} from './rules';

// Reading the stock pages' forms, making the API's checks first where the form can.

export type Parsed<T> = { ok: true; input: T } | { ok: false; message: string };

export const text = (form: FormData, name: string): string => String(form.get(name) ?? '').trim();

export const refuse = (message: string) => ({ ok: false, message }) as const;

export const WHOLE = /^\d+$/;

/** An optional cost in poysha: null when empty, undefined when it is not one the API takes. */
const readCost = (form: FormData): number | null | undefined => {
  const cost = text(form, 'cost');
  if (!cost) {
    return null;
  }
  const poysha = takaToPoysha(cost);
  return poysha !== null && poysha <= MAX_UNIT_COST_POYSHA ? poysha : undefined;
};

/** How many units, from 1; null when it is not a whole number the API takes. */
const readQuantity = (form: FormData): number | null => {
  const raw = text(form, 'quantity');
  const quantity = Number(raw);
  return WHOLE.test(raw) && quantity >= 1 && quantity <= MAX_QUANTITY ? quantity : null;
};

export interface LowLevelInput {
  warehouseId: string;
  variantId: string;
  /** Null: back to the default. */
  reorderLevel: number | null;
}

export const parseLowLevelForm = (form: FormData): Parsed<LowLevelInput> => {
  const warehouseId = text(form, 'warehouseId');
  const variantId = text(form, 'variantId');
  if (!warehouseId || !variantId) {
    return refuse(STOCK_FORM_ERRORS.invalid);
  }
  const level = text(form, 'level');
  if (level && !(WHOLE.test(level) && Number(level) <= MAX_LOW_LEVEL)) {
    return refuse(STOCK_FORM_ERRORS.level);
  }
  return {
    ok: true,
    input: { warehouseId, variantId, reorderLevel: level ? Number(level) : null },
  };
};

export interface BatchCostInput {
  batchId: string;
  /** Null: not known. */
  unitCostPoysha: number | null;
}

export const parseBatchCostForm = (form: FormData): Parsed<BatchCostInput> => {
  const batchId = text(form, 'batchId');
  if (!batchId) {
    return refuse(STOCK_FORM_ERRORS.invalid);
  }
  const unitCostPoysha = readCost(form);
  return unitCostPoysha === undefined
    ? refuse(STOCK_FORM_ERRORS.cost)
    : { ok: true, input: { batchId, unitCostPoysha } };
};

/** The first thing wrong with a printed expiry, or null. Empty is for the API to judge. */
const expiryError = (raw: string, expiresAt: string | null): string | null => {
  if (!raw) {
    return null;
  }
  if (expiresAt === null) {
    return STOCK_FORM_ERRORS.expiry;
  }
  return Date.parse(expiresAt) <= Date.now() ? STOCK_FORM_ERRORS.expiryPast : null;
};

/** A delivery, its fields checked in the order they appear. */
export const parseReceiptForm = (form: FormData): Parsed<ReceiptInput> => {
  const variantId = text(form, 'variantId');
  const warehouseId = text(form, 'warehouseId');
  if (!variantId || !warehouseId) {
    return refuse(variantId ? STOCK_FORM_ERRORS.hub : STOCK_FORM_ERRORS.invalid);
  }
  const quantity = readQuantity(form);
  if (quantity === null) {
    return refuse(STOCK_FORM_ERRORS.quantity);
  }
  const printed = text(form, 'expiry');
  const expiresAt = expiryDateToIso(printed);
  const lot = text(form, 'lot');
  const unitCostPoysha = readCost(form);
  const note = text(form, 'note');
  const problem =
    expiryError(printed, expiresAt) ??
    (lot.length > LOT_MAX_LENGTH ? STOCK_FORM_ERRORS.lotTooLong : null) ??
    (unitCostPoysha === undefined ? STOCK_FORM_ERRORS.cost : null) ??
    (note.length > STOCK_NOTE_MAX_LENGTH ? STOCK_FORM_ERRORS.noteTooLong : null);
  if (problem) {
    return refuse(problem);
  }
  return {
    ok: true,
    input: {
      warehouseId,
      variantId,
      quantity,
      expiresAt,
      batchCode: lot || null,
      unitCostPoysha: unitCostPoysha ?? null,
      note: note || null,
    },
  };
};

const countChangeOf = (value: string) =>
  COUNT_CHANGE_KEYS.includes(value as CountChange) ? COUNT_CHANGES[value as CountChange] : null;

/** A correction: what happened decides both the reason and whether units come on or go off. */
export const parseAdjustmentForm = (form: FormData): Parsed<AdjustmentInput> => {
  const warehouseId = text(form, 'warehouseId');
  const variantId = text(form, 'variantId');
  if (!warehouseId || !variantId) {
    return refuse(STOCK_FORM_ERRORS.invalid);
  }
  const change = countChangeOf(text(form, 'change'));
  if (!change) {
    return refuse(STOCK_FORM_ERRORS.change);
  }
  const quantity = readQuantity(form);
  if (quantity === null) {
    return refuse(STOCK_FORM_ERRORS.quantity);
  }
  const note = text(form, 'note');
  if (!note || note.length > STOCK_NOTE_MAX_LENGTH) {
    return refuse(note ? STOCK_FORM_ERRORS.noteTooLong : STOCK_FORM_ERRORS.noteMissing);
  }
  const { reason, sign } = change;
  return { ok: true, input: { warehouseId, variantId, delta: sign * quantity, reason, note } };
};

/** `all` writes off whatever is left when the API gets to it; otherwise a number is needed. */
export const parseWriteOffForm = (form: FormData): Parsed<{ batchId: string } & WriteOffInput> => {
  const batchId = text(form, 'batchId');
  const reason = WRITE_OFF_REASONS.find((known) => known === text(form, 'reason'));
  if (!batchId || !reason) {
    return refuse(STOCK_FORM_ERRORS.invalid);
  }
  const quantity = readQuantity(form);
  const isAll = text(form, 'all') !== '';
  if (!isAll && quantity === null) {
    return refuse(STOCK_FORM_ERRORS.quantity);
  }
  const note = text(form, 'note');
  if (note.length > STOCK_NOTE_MAX_LENGTH) {
    return refuse(STOCK_FORM_ERRORS.noteTooLong);
  }
  return {
    ok: true,
    input: {
      batchId,
      reason,
      note: note || null,
      ...(isAll || quantity === null ? {} : { quantity }),
    },
  };
};
