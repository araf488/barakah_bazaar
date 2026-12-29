import { cache } from 'react';

import { type CallerContext, callApi, callApiExplained } from '../../auth/api';
import type { StorageType } from '../catalog/rules';
import type { Loaded } from '../orders/api';
import { staffCaller } from '../session';
import type { StockListQuery } from './query';
import {
  type BatchState,
  EXPIRING_DAYS,
  PRODUCT_LIST_SIZE,
  STOCK_PAGE_SIZE,
  type WriteOffReason,
} from './rules';

// The staff stock routes (src/modules/inventory/stock-read.controller.ts and
// stock-correction.controller.ts).

export interface Paged<T> {
  items: T[];
  meta: {
    page: number;
    limit: number;
    totalItems: number;
    totalPages: number;
    hasNextPage: boolean;
  };
}

/** One pack at one hub. */
export interface StockLine {
  productId: string;
  productNameEn: string;
  variantId: string;
  sku: string;
  variantNameEn: string;
  warehouseId: string;
  warehouseCode: string;
  warehouseNameEn: string;
  /** False for a draft, or a pack or product switched off. */
  isOnSale: boolean;
  quantityOnHand: number;
  quantityReserved: number;
  /** On the shelf but past expiry, so not for sale. */
  quantityExpired: number;
  /** What can still be sold. */
  quantityAvailable: number;
  /** Null: the default. 0: no alert. */
  reorderLevel: number | null;
  /** Some left, but no more than the level. */
  isLow: boolean;
  nextExpiryAt: string | null;
}

/** What staff set about a hub. Null where nothing was entered. */
export interface HubInput {
  /** On labels and pick lists, such as DHK-GUL. */
  code: string;
  nameEn: string;
  nameBn: string | null;
  division: string;
  district: string;
  /** Upazila or thana. */
  unit: string;
  area: string | null;
  addressLine: string;
  postCode: string | null;
  latitude: number | null;
  longitude: number | null;
  /** How far it delivers; null for no limit. */
  serviceRadiusKm: number | null;
  /** What it has the equipment to keep. */
  storageTypes: StorageType[];
}

export interface Hub extends HubInput {
  id: string;
  isActive: boolean;
}

/** A pack a delivery can be booked for, as the search answers it. */
export interface FoundPack {
  variantId: string;
  sku: string;
  variantNameEn: string;
  productId: string;
  productNameEn: string;
}

export interface ReceiptInput {
  warehouseId: string;
  variantId: string;
  quantity: number;
  /** The end of the printed day. The API asks for it when the product is perishable. */
  expiresAt: string | null;
  batchCode: string | null;
  unitCostPoysha: number | null;
  note: string | null;
}

export interface AdjustmentInput {
  warehouseId: string;
  variantId: string;
  /** Signed: positive adds, negative removes. */
  delta: number;
  reason: 'ADJUSTMENT' | 'DAMAGE' | 'EXPIRY' | 'RETURN';
  note: string;
}

export interface WriteOffInput {
  reason: WriteOffReason;
  /** Everything left in the batch when absent. */
  quantity?: number | undefined;
  note: string | null;
}

export interface StockVariant {
  variantId: string;
  sku: string;
  nameEn: string;
  isActive: boolean;
}

export interface ProductStock {
  productId: string;
  nameEn: string;
  storageType: StorageType;
  isPerishable: boolean;
  shelfLifeHours: number | null;
  isOnSale: boolean;
  /** Every pack, stocked or not. */
  variants: StockVariant[];
  /** One for each pack and hub that has ever stocked it. */
  lines: StockLine[];
}

export interface StockBatch {
  id: string;
  variantId: string;
  sku: string;
  variantNameEn: string;
  warehouseId: string;
  warehouseCode: string;
  /** The supplier's lot number. */
  batchCode: string | null;
  /** Units left. */
  quantity: number;
  receivedAt: string;
  expiresAt: string | null;
  isExpired: boolean;
  /** Per unit, null when it was never entered. Absent for a role that may not see costs. */
  unitCostPoysha?: number | null;
}

export type MovementReason =
  | 'RECEIPT'
  | 'SALE'
  | 'RESERVED'
  | 'RELEASED'
  | 'ADJUSTMENT'
  | 'DAMAGE'
  | 'EXPIRY'
  | 'RETURN'
  | 'TRANSFER_IN'
  | 'TRANSFER_OUT';

/** One change to a count. */
export interface StockChange {
  id: string;
  variantId: string;
  sku: string;
  variantNameEn: string;
  warehouseCode: string;
  batchCode: string | null;
  /** Signed: positive added, negative removed. */
  delta: number;
  reason: MovementReason;
  note: string | null;
  /** Null for a sale, and for staff with no name on their account. */
  actorName: string | null;
  createdAt: string;
}

const INVENTORY = '/admin/inventory';
const enc = encodeURIComponent;

const read = async <T>(path: string): Promise<Loaded<T>> => {
  const caller = await staffCaller();
  return caller ? callApi<T>('GET', `${INVENTORY}${path}`, caller) : { ok: false, status: 401 };
};

/** Lowest first, or first to expire first when narrowed to what is expiring. */
export const listStock = cache(async (query: StockListQuery): Promise<Loaded<Paged<StockLine>>> => {
  const { page, show, hub, search } = query;
  const params = new URLSearchParams({ page: String(page), limit: String(STOCK_PAGE_SIZE) });
  if (hub) {
    params.set('warehouseId', hub);
  }
  if (search) {
    params.set('search', search);
  }
  if (show === 'expiring') {
    params.set('expiringWithinDays', String(EXPIRING_DAYS));
  } else if (show) {
    params.set('level', show);
  }
  return read(`?${params}`);
});

/** Closed hubs too: they may still hold stock. */
export const listHubs = cache(() => read<Hub[]>('/warehouses?includeInactive=true'));

export const getProductStock = cache((productId: string) =>
  read<ProductStock>(`/products/${enc(productId)}`),
);

/** One page of a product's batches or changes. */
const productList = <T>(
  productId: string,
  list: 'batches' | 'movements',
  page: number,
  filter: Record<string, string> = {},
) => {
  const params = new URLSearchParams({
    ...filter,
    page: String(page),
    limit: String(PRODUCT_LIST_SIZE),
  });
  return read<Paged<T>>(`/products/${enc(productId)}/${list}?${params}`);
};

export const listBatches = cache((productId: string, state: BatchState, page: number) =>
  productList<StockBatch>(productId, 'batches', page, { state }),
);

export const listStockChanges = cache((productId: string, page: number) =>
  productList<StockChange>(productId, 'movements', page),
);

/** Packs on the books whose product, name or SKU has the words, at most twenty. */
export const searchPacks = cache((search: string) =>
  read<FoundPack[]>(`/variants?${new URLSearchParams({ search })}`),
);

const HUBS = `${INVENTORY}/warehouses`;

export const staffHubApi = {
  create: (caller: CallerContext, input: HubInput) =>
    callApiExplained<Hub>('POST', HUBS, caller, input),
  update: (caller: CallerContext, id: string, input: HubInput) =>
    callApiExplained<Hub>('PATCH', `${HUBS}/${enc(id)}`, caller, input),
  /** Refused while it holds stock, or when no other hub could take over. */
  close: (caller: CallerContext, id: string) =>
    callApiExplained<Hub>('PATCH', `${HUBS}/${enc(id)}/deactivate`, caller),
  reopen: (caller: CallerContext, id: string) =>
    callApiExplained<Hub>('PATCH', `${HUBS}/${enc(id)}/reactivate`, caller),
};

export const staffStockApi = {
  receive: (caller: CallerContext, input: ReceiptInput) =>
    callApiExplained<{ id: string }>('POST', `${INVENTORY}/receipts`, caller, input),
  adjust: (caller: CallerContext, input: AdjustmentInput) =>
    callApiExplained<StockLine>('POST', `${INVENTORY}/adjustments`, caller, input),
  writeOff: (caller: CallerContext, batchId: string, input: WriteOffInput) =>
    callApiExplained<StockLine>(
      'POST',
      `${INVENTORY}/batches/${enc(batchId)}/write-off`,
      caller,
      input,
    ),
  /** Null goes back to the default. */
  setLowLevel: (
    caller: CallerContext,
    warehouseId: string,
    variantId: string,
    reorderLevel: number | null,
  ) =>
    callApiExplained<StockLine>(
      'PATCH',
      `${INVENTORY}/warehouses/${enc(warehouseId)}/variants/${enc(variantId)}/low-level`,
      caller,
      { reorderLevel },
    ),
  /** Null when it is not known. Refused for anyone but a super admin. */
  setBatchCost: (caller: CallerContext, batchId: string, unitCostPoysha: number | null) =>
    callApiExplained<{ id: string; unitCostPoysha: number | null }>(
      'PATCH',
      `${INVENTORY}/batches/${enc(batchId)}/cost`,
      caller,
      { unitCostPoysha },
    ),
};
