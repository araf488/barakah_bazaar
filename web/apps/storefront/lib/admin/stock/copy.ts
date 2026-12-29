import type { StorageType } from '../catalog/rules';
import type { MovementReason } from './api';
import type { BatchState, CountChange, StockFilter, WriteOffReason } from './rules';

// The words of the stock pages. English only, like the rest of the portal.

export const STOCK_FILTER_LABELS: Readonly<Record<StockFilter, string>> = {
  out: 'Out of stock',
  low: 'Running low',
  expiring: 'Expiring in 7 days',
};

export const STOCK_COPY = {
  title: 'Stock',
  count: { one: '{count} line', other: '{count} lines' },
  searchLabel: 'Search stock',
  searchHint: 'By product, pack or SKU. Each line is one pack at one hub.',
  searchSubmit: 'Search',
  hubFilter: 'Hub',
  allHubs: 'All hubs',
  closedHub: '{name} (closed)',
  showFilter: 'Show stock',
  all: 'All',
  filterHints: {
    out: 'Only packs on sale, in open hubs.',
    low: 'Only packs on sale, in open hubs. Low means 5 or fewer left, unless the hub has its own level.',
    expiring: 'First to expire first. Stock that has already expired is included.',
  } satisfies Record<StockFilter, string>,
  loadError: 'Stock could not be loaded just now.',
  retry: 'Try again',
  emptyAll: 'No stock yet. A pack appears here after its first delivery.',
  emptySearch: 'No stock matches.',
  emptyFilter: {
    out: 'Nothing on sale is out of stock.',
    low: 'Nothing on sale is running low.',
    expiring: 'Nothing expires in the next 7 days.',
  } satisfies Record<StockFilter, string>,
} as const;

/** What a line's numbers are called, the same in the list and on a product's page. */
export const LINE_COPY = {
  toSell: '{count} to sell',
  onShelf: '{count} on the shelf',
  reserved: '{count} reserved',
  expired: '{count} expired',
  expires: 'Expires {date}',
  expiredOn: 'Expired {date}',
  out: 'Out',
  low: 'Low',
  notOnSale: 'Not on sale',
} as const;

export const STORAGE_LABELS: Readonly<Record<StorageType, string>> = {
  AMBIENT: 'Room temperature',
  CHILLED: 'Keep chilled',
  FROZEN: 'Keep frozen',
};

export const PRODUCT_STOCK_COPY = {
  back: 'All stock',
  loadError: 'This product’s stock could not be loaded just now.',
  onSale: 'On sale',
  perishable: 'Perishable',
  shelfLife: 'Keeps for {time}',
  openCatalog: 'Open in catalog',
  linesTitle: 'Stock by hub',
  noPacks: 'This product has no packs yet, so there is nothing to stock.',
  packOff: 'Switched off',
  neverStocked: 'No hub has stocked this pack yet.',
  figures: {
    toSell: 'To sell',
    onShelf: 'On the shelf',
    reserved: 'Reserved',
    expired: 'Expired',
  },
  levelDefault: 'Low at {count} left, the default',
  level: 'Low at {count} left',
  levelOff: 'Low-stock alert off',
  change: 'Change',
  changeLevel: 'Change the low-stock level of {pack} at {hub}',
} as const;

export const LEVEL_COPY = {
  label: 'Units left that count as low',
  hint: '0 turns the alert off. Leave it empty for the default, 5.',
  save: 'Save level',
  saving: 'Saving…',
  saved: 'Level saved.',
} as const;

export const BATCH_STATE_LABELS: Readonly<Record<BatchState, string>> = {
  live: 'On the shelf',
  empty: 'Used up',
};

export const BATCHES_COPY = {
  title: 'Batches',
  intro:
    'Orders take the batch that expires first. Units added by a count correction are in no batch.',
  stateFilter: 'Show batches',
  loadError: 'The batches could not be loaded just now.',
  empty: {
    live: 'No batch has units left.',
    empty: 'No batch has been used up yet.',
  } satisfies Record<BatchState, string>,
  left: '{count} left',
  lot: 'Lot {code}',
  noLot: 'No lot number',
  received: 'Received {date}',
  noExpiry: 'No expiry date',
  cost: '{price} each',
  noCost: 'Purchase cost not entered',
  changeCost: 'Change the purchase cost of {batch}, {pack} at {hub}',
} as const;

export const COST_COPY = {
  label: 'Purchase cost of one unit (taka)',
  hint: 'Profit is worked out from this. Leave it empty if it is not known.',
  save: 'Save cost',
  saving: 'Saving…',
  saved: 'Cost saved.',
} as const;

export const REASON_LABELS: Readonly<Record<MovementReason, string>> = {
  RECEIPT: 'Delivery received',
  SALE: 'Sent out',
  RESERVED: 'Reserved',
  RELEASED: 'Released',
  ADJUSTMENT: 'Count corrected',
  DAMAGE: 'Damaged',
  EXPIRY: 'Expired',
  RETURN: 'Returned',
  TRANSFER_IN: 'Moved in',
  TRANSFER_OUT: 'Moved out',
};

export const HISTORY_COPY = {
  title: 'History',
  loadError: 'The history could not be loaded just now.',
  empty: 'Nothing has changed the count yet.',
  by: 'by {name}',
  unnamed: 'a staff member with no name set',
} as const;

export const RECEIVE_COPY = {
  title: 'Receive a delivery',
  open: 'Receive delivery',
  searchLabel: 'Find the product',
  searchHint: 'By product, pack or SKU, such as the code on the carton.',
  search: 'Search',
  searchError: 'Products could not be searched just now.',
  none: 'Nothing matches. Only packs that are switched on can be received.',
  more: 'Only the first {count} are shown. Add another word to narrow it down.',
  productError: 'This product could not be loaded just now.',
  hubsError: 'The hubs could not be loaded just now.',
  another: 'Choose another product',
  seeStock: 'See its stock',
  noPacks: 'This product has no pack that is switched on, so nothing can be received for it.',
  noHub: 'No open hub can store this product. It needs: {storage}.',
  pack: 'Pack',
  hub: 'Hub',
  hubHint: 'Only open hubs that can store this product.',
  chooseHub: 'Choose a hub',
  quantity: 'How many arrived',
  quantityHint: 'Count single packs, not cartons.',
  expiry: 'Expiry date',
  expiryHint: 'As printed. The packs can be sold until the end of that day.',
  expiryOptionalHint:
    'As printed. The packs can be sold until the end of that day. Leave it empty if there is none.',
  lot: 'Lot number (optional)',
  cost: 'Purchase cost of one pack (taka, optional)',
  costHint: 'Only a super admin can see or change it afterwards.',
  note: 'Note (optional)',
  save: 'Receive',
  saving: 'Receiving…',
  saved: 'Received {count} of {pack} at {hub}.',
} as const;

export const COUNT_CHANGE_LABELS: Readonly<Record<CountChange, string>> = {
  fewer: 'Counted fewer than shown',
  more: 'Counted more than shown',
  damaged: 'Damaged',
  expired: 'Expired',
  returned: 'Returned by a customer',
};

export const ADJUST_COPY = {
  open: 'Correct the count',
  openNamed: 'Correct the count of {pack} at {hub}',
  change: 'What happened',
  choose: 'Choose one',
  quantity: 'How many units',
  quantityHint: 'The difference, not the new total.',
  note: 'Why',
  hint: 'Units taken off come from the batch that expires first. Units added have no expiry date, so book a new delivery with Receive delivery instead.',
  save: 'Save count',
  saving: 'Saving…',
  saved: 'Count corrected.',
} as const;

export const WRITE_OFF_REASON_LABELS: Readonly<Record<WriteOffReason, string>> = {
  EXPIRY: 'Expired',
  DAMAGE: 'Damaged',
};

export const WRITE_OFF_COPY = {
  all: 'Write off all {count}',
  allNamed: 'Write off all {count} of {batch}, {pack} at {hub}',
  open: 'Write off some',
  openNamed: 'Write off some of {batch}, {pack} at {hub}',
  reason: 'Reason',
  quantity: 'How many units',
  quantityHint: '{count} left in this batch.',
  note: 'Note (optional)',
  save: 'Write off',
  saving: 'Writing off…',
  saved: 'Written off: {batch}, {pack} at {hub}.',
} as const;

export const STOCK_FORM_ERRORS = {
  invalid: 'Something in the form is not right. Reload the page and try again.',
  level: 'Enter a whole number from 0 to 1,000,000, or leave it empty for the default.',
  cost: 'Enter the cost in taka, up to 1,000,000, such as 450 or 450.50, or leave it empty.',
  hub: 'Choose the hub.',
  quantity: 'Enter how many as a whole number from 1 to 1,000,000.',
  expiry: 'Enter the expiry date as printed on the pack.',
  expiryPast: 'That expiry date has already passed, so these units cannot be put on sale.',
  lotTooLong: 'The lot number can be at most 60 characters.',
  noteTooLong: 'The note can be at most 500 characters.',
  change: 'Choose what happened.',
  noteMissing: 'Say why the count is changing.',
  /** For a change that would count twice if it were sent twice. */
  unconfirmed:
    'We could not tell whether this was saved. Check the product’s history before you try again.',
} as const;
