// The catalog's limits and choices, mirroring `AdminConstants` and the write DTOs in the API
// (src/modules/admin/admin.constants.ts, dto/admin-catalog.dto.ts). The API decides; these let
// the form say what is wrong before a round trip.

export const NAME_MAX_LENGTH = 200;
export const SLUG_MAX_LENGTH = 140;
export const DESCRIPTION_MAX_LENGTH = 5000;
export const SKU_MAX_LENGTH = 64;
export const UNIT_LABEL_MAX_LENGTH = 40;
export const BRAND_MAX_LENGTH = 120;
export const ALT_TEXT_MAX_LENGTH = 200;
export const CATALOG_SEARCH_MAX_LENGTH = 80;
/** ৳1,000,000: the API's `MAX_PRICE_POYSHA`. */
export const MAX_PRICE_POYSHA = 100_000_000;
/** The API's `MaxImportBytes` is about 1 MB; the form stops a bigger file before sending it. */
export const MAX_IMPORT_BYTES = 1_000_000;

/** Lowercase letters, digits and single hyphens: `AdminConstants.SlugPattern`. */
export const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export const PRICING_MODES = ['UNIT', 'WEIGHT'] as const;
export type PricingMode = (typeof PRICING_MODES)[number];

export const STORAGE_TYPES = ['AMBIENT', 'CHILLED', 'FROZEN'] as const;
export type StorageType = (typeof STORAGE_TYPES)[number];

export const LISTING_STATUSES = ['PUBLISHED', 'SCHEDULED', 'DRAFT', 'INACTIVE'] as const;
export type ListingStatus = (typeof LISTING_STATUSES)[number];

/** Image types the upload URL accepts (`ImageUploadUrlDto`). */
export const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;

/** Products per page in the staff list. */
export const PRODUCTS_PAGE_SIZE = 20;

/**
 * A slug from an English name: "Ajwa Dates 500g" → "ajwa-dates-500g". Used to start the slug
 * field; staff can change it, and the API checks the result.
 */
export const slugify = (name: string): string =>
  name
    .toLowerCase()
    .normalize('NFKD')
    // NFKD splits "é" into "e" and a combining accent; drop the accent, keep the letter.
    .replace(/\p{M}/gu, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, SLUG_MAX_LENGTH)
    .replace(/-+$/, '');

/** The CSV columns the import requires (`ImportProductsDto`); prices are in poysha. */
export const IMPORT_COLUMNS = [
  'slug',
  'nameEn',
  'nameBn',
  'categorySlug',
  'sku',
  'variantNameEn',
  'variantNameBn',
  'pricePoysha',
  'unitLabel',
] as const;
