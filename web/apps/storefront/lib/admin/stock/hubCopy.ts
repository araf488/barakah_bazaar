import type { StorageType } from '../catalog/rules';

// The words of the hub pages. English only, like the rest of the portal.

/** What a hub can keep, as opposed to how a product must be kept (`STORAGE_LABELS`). */
export const HUB_STORAGE_LABELS: Readonly<Record<StorageType, string>> = {
  AMBIENT: 'Room temperature',
  CHILLED: 'Chilled',
  FROZEN: 'Frozen',
};

export const STOCK_TABS_COPY = {
  label: 'Stock pages',
  stock: 'Stock',
  hubs: 'Hubs',
} as const;

export const HUBS_COPY = {
  title: 'Hubs',
  count: { one: '{count} hub', other: '{count} hubs' },
  add: 'Add a hub',
  loadError: 'The hubs could not be loaded just now.',
  empty: 'No hubs yet. Add one before you receive the first delivery.',
  closed: 'Closed',
  open: 'Open',
  stores: 'Stores: {storage}',
  radius: 'Delivers up to {km} km',
  noRadius: 'No distance limit',
  radiusUnused: 'Delivers up to {km} km, not applied until the map location is set',
} as const;

export const HUB_COPY = {
  back: 'All hubs',
  newTitle: 'Add a hub',
  newIntro: 'It opens as soon as it is added, and fills orders once it has stock.',
  loadError: 'This hub could not be loaded just now.',
  seeStock: 'See its stock',
  detailsHeading: 'Details',
  code: 'Code',
  codeHint: 'On labels and pick lists, such as DHK-GUL.',
  nameEn: 'Name in English',
  nameBn: 'Name in Bangla (optional)',
  addressHeading: 'Address',
  addressLine: 'House, road and a landmark',
  postCode: 'Post code (optional)',
  postCodeHint: 'Filled in from the area when it is known.',
  storageHeading: 'What it can store',
  storageHint: 'Only products kept this way can be received here.',
  deliveryHeading: 'Delivery',
  map: 'Map location (optional)',
  mapHint: 'Latitude and longitude as a map copies them, such as 23.7925, 90.4078.',
  radius: 'Delivers up to, in km (optional)',
  radiusHint:
    'Measured from the map location, for addresses that have one too. Leave it empty for no limit.',
  create: 'Add hub',
  creating: 'Adding…',
  save: 'Save hub',
  saving: 'Saving…',
  saved: 'Hub saved.',
} as const;

export const HUB_STATUS_COPY = {
  closeHeading: 'Close this hub',
  closeIntro:
    'A closed hub fills no orders and can receive no stock. It can be closed once nothing is left on its shelves, and opened again at any time.',
  close: 'Close hub',
  confirmTitle: 'Close {name}?',
  confirm: 'New orders will come from the other open hubs.',
  confirmClose: 'Yes, close it',
  keep: 'Keep it open',
  closing: 'Closing…',
  closed: '{name} is closed.',
  reopenHeading: 'This hub is closed',
  reopenIntro: 'It fills no orders and can receive no stock until it is opened again.',
  reopen: 'Open hub again',
  reopening: 'Opening…',
  reopened: '{name} is open again.',
} as const;

export const HUB_FORM_ERRORS = {
  code: 'Enter a code of up to 20 letters and digits, with single hyphens between them, such as DHK-GUL.',
  name: 'Enter the hub’s name, up to 120 characters.',
  nameBnTooLong: 'The Bangla name can be at most 120 characters.',
  place: 'Choose the division, district and upazila or thana.',
  addressLine: 'Enter the house, road or a landmark, up to 255 characters.',
  postCode: 'A post code has four digits.',
  storage: 'Choose at least one kind of storage.',
  map: 'Enter the map location as latitude, longitude, in Bangladesh, such as 23.7925, 90.4078.',
  radius: 'Enter the distance in whole kilometres, from 1 to 1,000, or leave it empty.',
} as const;
