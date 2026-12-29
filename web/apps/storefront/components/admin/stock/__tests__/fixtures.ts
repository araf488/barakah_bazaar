import type {
  Hub,
  Paged,
  ProductStock,
  StockBatch,
  StockChange,
  StockLine,
} from '../../../../lib/admin/stock/api';

export const line = (over: Partial<StockLine> = {}): StockLine => ({
  productId: 'p1',
  productNameEn: 'Ajwa Dates',
  variantId: 'v1',
  sku: 'AJW-500',
  variantNameEn: '500g pack',
  warehouseId: 'h1',
  warehouseCode: 'DHK-GUL',
  warehouseNameEn: 'Gulshan Hub',
  isOnSale: true,
  quantityOnHand: 1240,
  quantityReserved: 0,
  quantityExpired: 0,
  quantityAvailable: 1240,
  reorderLevel: null,
  isLow: false,
  nextExpiryAt: null,
  ...over,
});

export const hub = (over: Partial<Hub> = {}): Hub => ({
  id: 'h1',
  code: 'DHK-GUL',
  nameEn: 'Gulshan Hub',
  nameBn: null,
  division: 'Dhaka',
  district: 'Dhaka',
  unit: 'Gulshan',
  area: 'Banani',
  addressLine: 'House 12, Road 4',
  postCode: '1213',
  latitude: 23.7925,
  longitude: 90.4078,
  serviceRadiusKm: 15,
  storageTypes: ['AMBIENT', 'CHILLED'],
  isActive: true,
  ...over,
});

export const product = (over: Partial<ProductStock> = {}): ProductStock => ({
  productId: 'p1',
  nameEn: 'Ajwa Dates',
  storageType: 'CHILLED',
  isPerishable: true,
  shelfLifeHours: 72,
  isOnSale: true,
  variants: [{ variantId: 'v1', sku: 'AJW-500', nameEn: '500g pack', isActive: true }],
  lines: [line()],
  ...over,
});

export const batch = (over: Partial<StockBatch> = {}): StockBatch => ({
  id: 'b1',
  variantId: 'v1',
  sku: 'AJW-500',
  variantNameEn: '500g pack',
  warehouseId: 'h1',
  warehouseCode: 'DHK-GUL',
  batchCode: 'LOT-7',
  quantity: 42,
  receivedAt: '2026-12-20T04:00:00.000Z',
  expiresAt: '2027-01-15T17:59:59.000Z',
  isExpired: false,
  ...over,
});

export const change = (over: Partial<StockChange> = {}): StockChange => ({
  id: 'm1',
  variantId: 'v1',
  sku: 'AJW-500',
  variantNameEn: '500g pack',
  warehouseCode: 'DHK-GUL',
  batchCode: 'LOT-7',
  delta: 40,
  reason: 'RECEIPT',
  note: null,
  actorName: 'Rahim Uddin',
  createdAt: '2026-12-20T04:42:00.000Z',
  ...over,
});

/** One page of a list, as the API answers it. */
export const paged = <T>(items: T[], meta: Partial<Paged<T>['meta']> = {}) => ({
  ok: true as const,
  data: {
    items,
    meta: {
      page: 1,
      limit: 20,
      totalItems: items.length,
      totalPages: 1,
      hasNextPage: false,
      ...meta,
    },
  },
});
