import { takaToPoysha } from '../orders/rules';
import type { CategoryInput, ProductInput, VariantInput } from './api';
import { CATALOG_FORM_ERRORS } from './copy';
import {
  BRAND_MAX_LENGTH,
  DESCRIPTION_MAX_LENGTH,
  MAX_PRICE_POYSHA,
  NAME_MAX_LENGTH,
  PRICING_MODES,
  type PricingMode,
  SKU_MAX_LENGTH,
  SLUG_MAX_LENGTH,
  SLUG_PATTERN,
  STORAGE_TYPES,
  type StorageType,
  UNIT_LABEL_MAX_LENGTH,
} from './rules';

// Reading a catalog form: every check the API makes that the form can make first, in the order
// the fields appear, so the first problem named is the first one on screen.

export type Parsed<T> = { ok: true; input: T } | { ok: false; message: string };

const text = (form: FormData, name: string): string => String(form.get(name) ?? '').trim();
const optional = (form: FormData, name: string): string | null => text(form, name) || null;

const fill = (template: string, values: Record<string, string | number>): string =>
  Object.entries(values).reduce(
    (out, [key, value]) => out.replace(`{${key}}`, String(value)),
    template,
  );

const tooLong = (value: string | null, max: number, field: string): string | null =>
  value && value.length > max ? fill(CATALOG_FORM_ERRORS.tooLong, { field, max }) : null;

const WHOLE = /^\d+$/;

/** An optional whole number of at least `min`: null when empty, NaN when not a whole number. */
const optionalWhole = (value: string, min: number): number | null => {
  if (!value) {
    return null;
  }
  return WHOLE.test(value) && Number(value) >= min ? Number(value) : Number.NaN;
};

const wholeError = (value: number | null, field: string): string | null =>
  Number.isNaN(value) ? fill(CATALOG_FORM_ERRORS.wholeNumber, { field }) : null;

const slugError = (slug: string): string | null =>
  SLUG_PATTERN.test(slug) ? tooLong(slug, SLUG_MAX_LENGTH, 'The slug') : CATALOG_FORM_ERRORS.slug;

const namesError = (nameEn: string, nameBn: string): string | null => {
  if (!nameEn) {
    return CATALOG_FORM_ERRORS.nameEn;
  }
  if (!nameBn) {
    return CATALOG_FORM_ERRORS.nameBn;
  }
  return (
    tooLong(nameEn, NAME_MAX_LENGTH, 'The English name') ??
    tooLong(nameBn, NAME_MAX_LENGTH, 'The Bangla name')
  );
};

const firstOf = (...errors: (string | null)[]): string | null =>
  errors.find((error) => error !== null) ?? null;

const refuse = <T>(message: string): Parsed<T> => ({ ok: false, message });

/** The product details form, for create and edit alike. */
export const parseProductForm = (form: FormData): Parsed<ProductInput> => {
  const pricingMode = text(form, 'pricingMode') as PricingMode;
  const storageType = text(form, 'storageType') as StorageType;
  if (!PRICING_MODES.includes(pricingMode) || !STORAGE_TYPES.includes(storageType)) {
    return refuse(CATALOG_FORM_ERRORS.invalid);
  }
  const input: ProductInput = {
    slug: text(form, 'slug'),
    nameEn: text(form, 'nameEn'),
    nameBn: text(form, 'nameBn'),
    descriptionEn: optional(form, 'descriptionEn'),
    descriptionBn: optional(form, 'descriptionBn'),
    categoryId: text(form, 'categoryId'),
    brand: optional(form, 'brand'),
    pricingMode,
    isPerishable: form.get('isPerishable') === 'on',
    shelfLifeHours: optionalWhole(text(form, 'shelfLifeHours'), 1),
    storageType,
    maxDeliveryDistanceKm: optionalWhole(text(form, 'maxDeliveryDistanceKm'), 1),
  };
  const error = firstOf(
    slugError(input.slug),
    namesError(input.nameEn, input.nameBn),
    tooLong(input.descriptionEn, DESCRIPTION_MAX_LENGTH, 'The English description'),
    tooLong(input.descriptionBn, DESCRIPTION_MAX_LENGTH, 'The Bangla description'),
    input.categoryId ? null : CATALOG_FORM_ERRORS.category,
    tooLong(input.brand, BRAND_MAX_LENGTH, 'The brand'),
    wholeError(input.shelfLifeHours, 'The shelf life'),
    input.isPerishable && input.shelfLifeHours === null ? CATALOG_FORM_ERRORS.shelfLife : null,
    wholeError(input.maxDeliveryDistanceKm, 'The furthest delivery'),
  );
  return error ? refuse(error) : { ok: true, input };
};

const priceOf = (value: string): number | null => {
  const poysha = takaToPoysha(value);
  return poysha !== null && poysha >= 1 && poysha <= MAX_PRICE_POYSHA ? poysha : null;
};

const compareAtError = (raw: string, compareAt: number | null, price: number): string | null => {
  if (!raw) {
    return null;
  }
  return compareAt !== null && compareAt > price ? null : CATALOG_FORM_ERRORS.compareAt;
};

/** A variant form. A product priced by weight needs every variant's weight. */
export const parseVariantForm = (
  form: FormData,
  pricingMode: PricingMode,
): Parsed<VariantInput> => {
  const price = priceOf(text(form, 'price'));
  if (price === null) {
    return refuse(CATALOG_FORM_ERRORS.price);
  }
  const compareAtRaw = text(form, 'compareAt');
  const input: VariantInput = {
    sku: text(form, 'sku'),
    nameEn: text(form, 'nameEn'),
    nameBn: text(form, 'nameBn'),
    pricePoysha: price,
    compareAtPricePoysha: compareAtRaw ? priceOf(compareAtRaw) : null,
    weightGrams: optionalWhole(text(form, 'weightGrams'), 1),
    unitLabel: text(form, 'unitLabel'),
  };
  const error = firstOf(
    input.sku ? tooLong(input.sku, SKU_MAX_LENGTH, 'The SKU') : CATALOG_FORM_ERRORS.sku,
    namesError(input.nameEn, input.nameBn),
    compareAtError(compareAtRaw, input.compareAtPricePoysha, price),
    wholeError(input.weightGrams, 'The weight'),
    pricingMode === 'WEIGHT' && input.weightGrams === null ? CATALOG_FORM_ERRORS.weight : null,
    input.unitLabel
      ? tooLong(input.unitLabel, UNIT_LABEL_MAX_LENGTH, 'The unit label')
      : CATALOG_FORM_ERRORS.unitLabel,
  );
  return error ? refuse(error) : { ok: true, input };
};

const HTTPS = /^https:\/\/\S+$/;

/** A category form. Order defaults to 0, the top of the list. */
export const parseCategoryForm = (form: FormData): Parsed<CategoryInput> => {
  const sortOrder = optionalWhole(text(form, 'sortOrder'), 0);
  const input: CategoryInput = {
    slug: text(form, 'slug'),
    nameEn: text(form, 'nameEn'),
    nameBn: text(form, 'nameBn'),
    parentId: optional(form, 'parentId'),
    imageUrl: optional(form, 'imageUrl'),
    sortOrder: sortOrder ?? 0,
  };
  const error = firstOf(
    slugError(input.slug),
    namesError(input.nameEn, input.nameBn),
    input.imageUrl && !HTTPS.test(input.imageUrl) ? CATALOG_FORM_ERRORS.imageUrl : null,
    Number.isNaN(sortOrder)
      ? fill(CATALOG_FORM_ERRORS.wholeNumberFromZero, { field: 'The order' })
      : null,
  );
  return error ? refuse(error) : { ok: true, input };
};
