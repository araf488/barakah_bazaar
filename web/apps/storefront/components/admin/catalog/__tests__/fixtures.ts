import type {
  AdminCategory,
  AdminProductDetail,
  AdminProductImage,
  AdminProductSummary,
  AdminVariant,
} from '../../../../lib/admin/catalog/api';

export const variant = (over: Partial<AdminVariant> = {}): AdminVariant => ({
  id: 'v1',
  sku: 'AJW-500',
  nameEn: '500g pack',
  nameBn: '৫০০ গ্রাম',
  pricePoysha: 12550,
  compareAtPricePoysha: null,
  weightGrams: null,
  unitLabel: '500g',
  isDefault: true,
  isActive: true,
  ...over,
});

export const image = (over: Partial<AdminProductImage> = {}): AdminProductImage => ({
  id: 'i1',
  url: 'https://cdn.test/a.png',
  altText: 'Front of the pack',
  sortOrder: 0,
  isPrimary: true,
  createdAt: '2026-12-01T00:00:00.000Z',
  ...over,
});

export const category = (over: Partial<AdminCategory> = {}): AdminCategory => ({
  id: 'c1',
  slug: 'dates',
  nameEn: 'Dates',
  nameBn: 'খেজুর',
  parentId: null,
  imageUrl: null,
  sortOrder: 0,
  isActive: true,
  productCount: 3,
  ...over,
});

export const detail = (over: Partial<AdminProductDetail> = {}): AdminProductDetail => ({
  id: 'p1',
  slug: 'ajwa-dates',
  nameEn: 'Ajwa Dates',
  nameBn: 'আজওয়া খেজুর',
  descriptionEn: 'Soft and sweet.',
  descriptionBn: null,
  categoryId: 'c1',
  categoryNameEn: 'Dates',
  brand: 'Kalmi',
  pricingMode: 'UNIT',
  isPerishable: false,
  shelfLifeHours: null,
  storageType: 'AMBIENT',
  maxDeliveryDistanceKm: null,
  status: 'DRAFT',
  publishedAt: null,
  updatedAt: '2026-12-08T05:30:00.000Z',
  variants: [variant()],
  images: [],
  ...over,
});

export const summary = (over: Partial<AdminProductSummary> = {}): AdminProductSummary => ({
  id: 'p1',
  slug: 'ajwa-dates',
  nameEn: 'Ajwa Dates',
  nameBn: 'আজওয়া খেজুর',
  categoryId: 'c1',
  categoryNameEn: 'Dates',
  status: 'PUBLISHED',
  variantCount: 2,
  fromPricePoysha: 12550,
  imageUrl: null,
  updatedAt: '2026-12-08T05:30:00.000Z',
  ...over,
});
