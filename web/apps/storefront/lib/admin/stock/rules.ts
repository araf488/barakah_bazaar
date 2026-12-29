// The stock pages' limits and choices, mirroring `InventoryConstants` and the DTOs in the API
// (src/modules/inventory/inventory.constants.ts, dto/). The API decides.

/** What the stock list can be narrowed to; `expiring` includes what has already expired. */
export const STOCK_FILTERS = ['out', 'low', 'expiring'] as const;
export type StockFilter = (typeof STOCK_FILTERS)[number];

/** A batch with units left, or one that is used up. */
export const BATCH_STATES = ['live', 'empty'] as const;
export type BatchState = (typeof BATCH_STATES)[number];

/** How far ahead "expiring" looks, the same as the dashboard's stock card. */
export const EXPIRING_DAYS = 7;

/** Units left that count as low where a hub has no level of its own (`DefaultLowStockLevel`). */
export const DEFAULT_LOW_LEVEL = 5;

/** The most units one delivery or correction may move (`MaxMovementQuantity`). */
export const MAX_QUANTITY = 1_000_000;
/** The highest level the API takes, the same number. */
export const MAX_LOW_LEVEL = MAX_QUANTITY;

/** ৳1,000,000: the API's `MaxUnitCostPoysha`. */
export const MAX_UNIT_COST_POYSHA = 100_000_000;

export const STOCK_SEARCH_MAX_LENGTH = 80;

export const STOCK_PAGE_SIZE = 20;
/** Batches, and changes, shown at a time on a product's page. */
export const PRODUCT_LIST_SIZE = 10;

export const LOT_MAX_LENGTH = 60;
export const STOCK_NOTE_MAX_LENGTH = 500;

/** Packs one search answers (`VariantSearchLimit`). */
export const PACK_SEARCH_LIMIT = 20;

/**
 * What staff say happened to a count, and what each sends: the API's reason, and whether units
 * come on or go off. Pairing them leaves no way to add units as "damaged".
 */
export const COUNT_CHANGES = {
  fewer: { reason: 'ADJUSTMENT', sign: -1 },
  more: { reason: 'ADJUSTMENT', sign: 1 },
  damaged: { reason: 'DAMAGE', sign: -1 },
  expired: { reason: 'EXPIRY', sign: -1 },
  returned: { reason: 'RETURN', sign: 1 },
} as const;
export type CountChange = keyof typeof COUNT_CHANGES;
export const COUNT_CHANGE_KEYS = Object.keys(COUNT_CHANGES) as CountChange[];

/** Why a batch is thrown away. */
export const WRITE_OFF_REASONS = ['EXPIRY', 'DAMAGE'] as const;
export type WriteOffReason = (typeof WRITE_OFF_REASONS)[number];

export const HUB_CODE_MAX_LENGTH = 20;
/** Capital letters, digits and single hyphens. */
export const HUB_CODE_PATTERN = /^[A-Z0-9]+(?:-[A-Z0-9]+)*$/;
export const HUB_NAME_MAX_LENGTH = 120;

/** Longer than Bangladesh, so anything past it is a slip. The API has no upper limit. */
export const MAX_HUB_RADIUS_KM = 1000;

/** A box around Bangladesh. The API takes any point on earth; this catches a swapped pair. */
const MAP_BOUNDS = { latitude: [20, 27], longitude: [88, 93] } as const;
const MAP_POINT = /^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/;

const isWithin = (value: number, [low, high]: readonly [number, number]): boolean =>
  value >= low && value <= high;

export interface MapPoint {
  latitude: number;
  longitude: number;
}

/** "23.7925, 90.4078", as a map copies it. Null when it is not a point in Bangladesh. */
export const parseMapPoint = (value: string): MapPoint | null => {
  const match = MAP_POINT.exec(value);
  if (!match) {
    return null;
  }
  const point = { latitude: Number(match[1]), longitude: Number(match[2]) };
  return isWithin(point.latitude, MAP_BOUNDS.latitude) &&
    isWithin(point.longitude, MAP_BOUNDS.longitude)
    ? point
    : null;
};

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const DATE_LENGTH = 10;
// Bangladesh keeps one offset all year, so a fixed +06:00 is exact.
const DHAKA_OFFSET_MS = 6 * 60 * 60 * 1000;

/**
 * A printed expiry date, "2027-01-01", as the last instant of that day in Dhaka: the goods are
 * good all through it. Null for a date that does not exist, such as 30 February.
 */
export const expiryDateToIso = (value: string): string | null => {
  if (!DATE.test(value)) {
    return null;
  }
  const instant = new Date(`${value}T23:59:59.999+06:00`);
  if (Number.isNaN(instant.getTime())) {
    return null;
  }
  const readBack = new Date(instant.getTime() + DHAKA_OFFSET_MS).toISOString();
  return readBack.slice(0, DATE_LENGTH) === value ? instant.toISOString() : null;
};
