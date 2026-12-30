import { cache } from 'react';

import { type CallerContext, callApi, callApiExplained } from '../../auth/api';
import type { Loaded } from '../orders/api';
import { staffCaller } from '../session';
import {
  type ListingStatus,
  type PricingMode,
  PRODUCTS_PAGE_SIZE,
  type StorageType,
} from './rules';

// The staff catalog routes (src/modules/admin/admin-catalog*.controller.ts).

export interface AdminProductSummary {
  id: string;
  slug: string;
  nameEn: string;
  nameBn: string;
  categoryId: string;
  categoryNameEn: string;
  status: ListingStatus;
  variantCount: number;
  fromPricePoysha: number | null;
  imageUrl: string | null;
  updatedAt: string;
}

export interface AdminVariant {
  id: string;
  sku: string;
  nameEn: string;
  nameBn: string;
  pricePoysha: number;
  compareAtPricePoysha: number | null;
  weightGrams: number | null;
  unitLabel: string;
  isDefault: boolean;
  isActive: boolean;
}

export interface AdminProductImage {
  id: string;
  url: string;
  altText: string | null;
  sortOrder: number;
  isPrimary: boolean;
  createdAt: string;
}

export interface AdminProductDetail {
  id: string;
  slug: string;
  nameEn: string;
  nameBn: string;
  descriptionEn: string | null;
  descriptionBn: string | null;
  categoryId: string;
  categoryNameEn: string;
  brand: string | null;
  pricingMode: PricingMode;
  isPerishable: boolean;
  shelfLifeHours: number | null;
  storageType: StorageType;
  maxDeliveryDistanceKm: number | null;
  status: ListingStatus;
  publishedAt: string | null;
  updatedAt: string;
  variants: AdminVariant[];
  images: AdminProductImage[];
}

export interface AdminCategory {
  id: string;
  slug: string;
  nameEn: string;
  nameBn: string;
  parentId: string | null;
  imageUrl: string | null;
  sortOrder: number;
  isActive: boolean;
  productCount: number;
}

export interface ProductPage {
  items: AdminProductSummary[];
  meta: {
    page: number;
    limit: number;
    totalItems: number;
    totalPages: number;
    hasNextPage: boolean;
  };
}

export interface ProductListQuery {
  page: number;
  status?: ListingStatus;
  categoryId?: string;
  search?: string;
}

export interface ImportIssue {
  line: number;
  column: string | null;
  message: string;
}

export interface ImportReport {
  dryRun: boolean;
  applied: boolean;
  totalRows: number;
  productsCreated: number;
  variantsCreated: number;
  issues: ImportIssue[];
}

export interface UploadTicket {
  signedUrl: string;
  expiresInSeconds: number;
  objectPath: string;
}

/** The product fields staff write; null clears an optional one. */
export interface ProductInput {
  slug: string;
  nameEn: string;
  nameBn: string;
  descriptionEn: string | null;
  descriptionBn: string | null;
  categoryId: string;
  brand: string | null;
  pricingMode: PricingMode;
  isPerishable: boolean;
  shelfLifeHours: number | null;
  storageType: StorageType;
  maxDeliveryDistanceKm: number | null;
}

export interface VariantInput {
  sku: string;
  nameEn: string;
  nameBn: string;
  pricePoysha: number;
  compareAtPricePoysha: number | null;
  weightGrams: number | null;
  unitLabel: string;
}

export interface CategoryInput {
  slug: string;
  nameEn: string;
  nameBn: string;
  parentId: string | null;
  sortOrder: number;
}

const CATALOG = '/admin/catalog';
const unsigned = { ok: false, status: 401 } as const;
const enc = encodeURIComponent;
const categoryImage = (id: string): string => `${CATALOG}/categories/${enc(id)}/image`;

export const listStaffProducts = cache(
  async (query: ProductListQuery): Promise<Loaded<ProductPage>> => {
    const caller = await staffCaller();
    if (!caller) {
      return unsigned;
    }
    const params = new URLSearchParams({
      page: String(query.page),
      limit: String(PRODUCTS_PAGE_SIZE),
    });
    for (const key of ['status', 'categoryId', 'search'] as const) {
      const value = query[key];
      if (value) {
        params.set(key, value);
      }
    }
    return callApi<ProductPage>('GET', `${CATALOG}/products?${params}`, caller);
  },
);

export const getStaffProduct = cache(async (id: string): Promise<Loaded<AdminProductDetail>> => {
  const caller = await staffCaller();
  return caller
    ? callApi<AdminProductDetail>('GET', `${CATALOG}/products/${enc(id)}`, caller)
    : unsigned;
});

export const listStaffCategories = cache(async (): Promise<Loaded<AdminCategory[]>> => {
  const caller = await staffCaller();
  return caller ? callApi<AdminCategory[]>('GET', `${CATALOG}/categories`, caller) : unsigned;
});

/** Every write keeps the refusal's message: a taken slug or SKU is named by the API. */
export const staffCatalogApi = {
  createProduct: (caller: CallerContext, input: ProductInput) =>
    callApiExplained<{ id: string }>('POST', `${CATALOG}/products`, caller, input),
  updateProduct: (caller: CallerContext, id: string, input: ProductInput) =>
    callApiExplained<{ id: string }>('PATCH', `${CATALOG}/products/${enc(id)}`, caller, input),
  publish: (caller: CallerContext, id: string) =>
    callApiExplained<{ id: string }>('PATCH', `${CATALOG}/products/${enc(id)}/publish`, caller),
  unpublish: (caller: CallerContext, id: string) =>
    callApiExplained<{ id: string }>('PATCH', `${CATALOG}/products/${enc(id)}/unpublish`, caller),
  createVariant: (caller: CallerContext, productId: string, input: VariantInput) =>
    callApiExplained<{ id: string }>(
      'POST',
      `${CATALOG}/products/${enc(productId)}/variants`,
      caller,
      input,
    ),
  updateVariant: (caller: CallerContext, id: string, input: VariantInput) =>
    callApiExplained<{ id: string }>('PATCH', `${CATALOG}/variants/${enc(id)}`, caller, input),
  createCategory: (caller: CallerContext, input: CategoryInput) =>
    callApiExplained<{ id: string }>('POST', `${CATALOG}/categories`, caller, input),
  updateCategory: (caller: CallerContext, id: string, input: CategoryInput) =>
    callApiExplained<{ id: string }>('PATCH', `${CATALOG}/categories/${enc(id)}`, caller, input),
  deactivateCategory: (caller: CallerContext, id: string) =>
    callApiExplained<{ id: string }>(
      'PATCH',
      `${CATALOG}/categories/${enc(id)}/deactivate`,
      caller,
    ),
  categoryUploadUrl: (caller: CallerContext, id: string, fileName: string, contentType: string) =>
    callApiExplained<UploadTicket>('POST', `${categoryImage(id)}/upload-url`, caller, {
      fileName,
      contentType,
    }),
  setCategoryImage: (caller: CallerContext, id: string, objectPath: string) =>
    callApiExplained<{ id: string }>('PUT', categoryImage(id), caller, { objectPath }),
  removeCategoryImage: (caller: CallerContext, id: string) =>
    callApiExplained<{ id: string }>('DELETE', categoryImage(id), caller),
  importProducts: (caller: CallerContext, csv: string, dryRun: boolean) =>
    callApiExplained<ImportReport>('POST', `${CATALOG}/import`, caller, { csv, dryRun }),
  uploadUrl: (caller: CallerContext, productId: string, fileName: string, contentType: string) =>
    callApiExplained<UploadTicket>(
      'POST',
      `${CATALOG}/products/${enc(productId)}/images/upload-url`,
      caller,
      {
        fileName,
        contentType,
      },
    ),
  addImage: (
    caller: CallerContext,
    productId: string,
    objectPath: string,
    altText: string | null,
    isPrimary: boolean,
  ) =>
    callApiExplained<AdminProductImage>(
      'POST',
      `${CATALOG}/products/${enc(productId)}/images`,
      caller,
      {
        objectPath,
        ...(altText ? { altText } : {}),
        isPrimary,
      },
    ),
  updateImage: (caller: CallerContext, id: string, altText: string | null) =>
    callApiExplained<AdminProductImage>('PATCH', `${CATALOG}/images/${enc(id)}`, caller, {
      altText,
    }),
  makePrimary: (caller: CallerContext, id: string) =>
    callApiExplained<AdminProductImage>('PATCH', `${CATALOG}/images/${enc(id)}/primary`, caller),
  deleteImage: (caller: CallerContext, id: string) =>
    callApiExplained<undefined>('DELETE', `${CATALOG}/images/${enc(id)}`, caller),
};
