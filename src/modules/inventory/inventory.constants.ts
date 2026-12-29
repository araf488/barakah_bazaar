import { StorageType } from '../../infra/prisma/prisma-client';

/** Inventory-module constants. Cross-cutting values live in app.constants.ts. */
export const InventoryConstants = {
  RouteBase: 'admin/inventory',
  WarehouseResourceName: 'Warehouse',
  StockResourceName: 'Stock line',
  VariantResourceName: 'Product variant',
  ProductResourceName: 'Product',
  BatchResourceName: 'Batch',
  MaxWarehouseCodeLength: 20,
  MaxNoteLength: 500,
  MaxBatchCodeLength: 60,
  /** A single receipt or adjustment above this is almost certainly a typo. */
  MaxMovementQuantity: 1_000_000,
  /** Highest purchase cost per unit, in poysha: 10 lakh taka, the ceiling on a selling price. */
  MaxUnitCostPoysha: 100_000_000,
  /** Units left that count as low where a hub has set no level of its own. */
  DefaultLowStockLevel: 5,
  /** Longest text the stock and pack searches accept. */
  MaxSearchLength: 80,
  /** Packs one search answers. A longer list means the search needs another word. */
  VariantSearchLimit: 20,
  /** Pack and hub lines one product can show. Far above any real catalogue. */
  MaxProductLines: 500,
  /**
   * Postgres advisory-lock key serialising hub activation changes. Arbitrary but fixed; it must
   * never be reused by another lock.
   */
  WarehouseLifecycleLockKey: 7_301_001,
  /**
   * Storage conditions that need equipment (a chiller or a freezer). Taking the last active hub
   * that can hold one of these out of service, or editing it out of the hub, is refused: every
   * product in that condition would become unreceivable.
   */
  ColdStorageTypes: [StorageType.CHILLED, StorageType.FROZEN],
} as const;

export const InventoryAuditActions = {
  WarehouseCreated: 'warehouse.created',
  WarehouseUpdated: 'warehouse.updated',
  WarehouseDeactivated: 'warehouse.deactivated',
  WarehouseReactivated: 'warehouse.reactivated',
  StockReceived: 'stock.received',
  StockAdjusted: 'stock.adjusted',
  LowLevelChanged: 'stock.low_level_changed',
  BatchCostChanged: 'stock.cost_changed',
} as const;

export const InventoryMessages = {
  /** {0} = warehouse code. */
  WarehouseCodeTakenTemplate: 'A warehouse with the code "{0}" already exists.',
  /** The variant must exist and be sellable before stock can be booked against it. */
  VariantUnavailable: 'That product variant does not exist or is inactive.',
  /** Refusing an adjustment that would drive stock below zero. */
  InsufficientStockTemplate:
    'Only {0} units are on hand. An adjustment cannot take stock below zero.',
  /** Refusing to remove stock that is promised to an open order. */
  ReservedStockTemplate:
    '{0} of the {1} units on hand are reserved for open orders and cannot be removed until those are sent or cancelled.',
  /** A receipt must say when the goods expire, for anything perishable. */
  ExpiryRequired: 'This product is perishable, so a receipt must include the batch expiry date.',
  /** An expiry already in the past cannot be received as sellable stock. */
  ExpiryInPast: 'The expiry date has already passed. Receive it as a write-off instead.',
  /**
   * The typed expiry is further out than the product's whole shelf life allows.
   *
   * A plausibility check, not a calculation: shelf life runs from production, and stock always
   * arrives partway through it, so the true expiry is always sooner than received + shelf
   * life. Anything LATER than that ceiling is a typo — a year mistyped, or the wrong box.
   */
  ExpiryBeyondShelfLifeTemplate:
    'That expiry is more than {0} hours away, which is longer than this product keeps. Check the date on the batch.',
  /** The hub cannot hold this product's storage condition. */
  StorageNotSupportedTemplate: 'This hub cannot store {0} items. Receive them into a hub that can.',
  /** Refusing to deactivate a warehouse that still holds stock. */
  WarehouseHoldsStock:
    'This warehouse still holds stock. Sell it, write it off or correct the count to zero first.',
  /** Refusing to deactivate the only active hub. */
  LastActiveWarehouse:
    'This is the only active warehouse. Open or reactivate another hub before taking this one out of service.',
  /** Refusing to take, or edit out, the last active hub able to hold a cold condition. {0} = storage type. */
  LastColdCapableWarehouseTemplate:
    'This is the only active hub that can store {0} items. Open or reactivate another {0}-capable hub first.',
  /** Refusing a receipt into a hub that is out of service. */
  WarehouseInactive:
    'This warehouse is out of service. Reactivate it before receiving stock into it.',
  /** Refusing a positive adjustment into a hub that is out of service. */
  WarehouseInactiveForAdjustment:
    'This warehouse is out of service. Reactivate it before adding stock to it.',
  /** Returned (409) when a write-off asks for more than the batch holds. {0} = units left in it. */
  BatchShortTemplate: 'This batch has {0} units left. Reload the page and try again.',
  /** No stock line exists yet for this warehouse and variant. */
  NoStockLine: 'No stock has ever been received for this variant at this warehouse.',
} as const;
