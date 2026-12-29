// The words of the delivery zone pages. English only, like the rest of the portal.

export const DELIVERY_TABS_COPY = {
  label: 'Delivery pages',
  zones: 'Zones',
  slots: 'Slots',
} as const;

export const ZONES_COPY = {
  title: 'Delivery zones',
  count: { one: '{count} zone', other: '{count} zones' },
  add: 'Add a zone',
  intro:
    'An address pays the fee of the zone that names its place most exactly: a thana before its district, a district before its division. Every other address pays the default zone’s fee.',
  loadError: 'The delivery zones could not be loaded just now.',
  empty: 'No zones yet. Nobody can order until there is a default zone.',
  noDefault:
    'There is no default zone switched on, so an address that no zone names cannot order. Open a zone and make it the default.',
  isDefault: 'Default',
  on: 'On',
  off: 'Off',
  fee: '{fee} delivery',
  free: 'Free delivery',
  freeFrom: 'Free from {amount}',
  neverFree: 'Never free',
  everywhereElse: 'Every address no other zone names',
  noPlaces: 'No places yet, so no address pays this fee',
  andMore: '{places} and {count} more',
} as const;

export const ZONE_COPY = {
  back: 'All zones',
  newTitle: 'Add a zone',
  newIntro: 'It sets the fee for its places as soon as it is added.',
  loadError: 'This zone could not be loaded just now.',
  detailsHeading: 'Details',
  nameEn: 'Name in English',
  nameHint: 'Only staff see it.',
  nameBn: 'Name in Bangla (optional)',
  feeHeading: 'Fee',
  fee: 'Delivery fee in taka',
  feeHint: 'Enter 0 to deliver free always.',
  freeFrom: 'Free delivery from, in taka (optional)',
  freeFromHint: 'Baskets of this much or more deliver free. Leave it empty for never.',
  create: 'Add zone',
  creating: 'Adding…',
  save: 'Save zone',
  saving: 'Saving…',
  saved: 'Zone saved.',
} as const;

export const PLACES_COPY = {
  heading: 'Places',
  intro: 'Choose a division, then narrow it down as far as this fee goes.',
  defaultIntro:
    'This is the default zone, so it already covers every address no other zone names. Add a place here only to take it out of a wider zone.',
  wholeDivision: 'All of {name} division',
  wholeDistrict: 'All of {name} district',
  unit: '{unit}, {district}',
  add: 'Add place',
  listLabel: 'Places in this zone',
  none: 'No places yet.',
  remove: 'Remove {place}',
  added: '{place} added. Save the zone to keep it.',
  removed: '{place} removed. Save the zone to keep the change.',
  chooseFirst: 'Choose a division first.',
  already: '{place} is already in this zone.',
  taken: '{place} is in the zone “{zone}”. Remove it there first.',
  tooMany: 'A zone can name at most 500 places. Choose a whole district or division instead.',
} as const;

/** On the default zone's own page, in place of switching it off. */
export const IS_DEFAULT_COPY = {
  heading: 'This is the default zone',
  intro:
    'It sets the fee for every address no other zone names, so it cannot be switched off. To change that, open another zone and make it the default.',
} as const;

export const DEFAULT_ZONE_COPY = {
  heading: 'Make this the default zone',
  intro:
    'The default zone sets the fee for every address no other zone names. There is always exactly one.',
  button: 'Make default',
  pending: 'Changing…',
  confirm: {
    question: 'Make {name} the default zone?',
    warning: 'From the next order, every address no zone names pays this zone’s fee.',
    button: 'Yes, make it the default',
    keep: 'Leave it as it is',
  },
  done: '{name} is now the default zone.',
} as const;

export const ZONE_OFF_COPY = {
  heading: 'Switch this zone off',
  intro:
    'Its places then pay the fee of a wider zone that covers them, or of the default zone. It keeps its places, and can be switched on again at any time.',
  button: 'Switch off',
  pending: 'Switching off…',
  confirm: {
    question: 'Switch {name} off?',
    warning: 'The fee for its places changes from the next order.',
    button: 'Yes, switch it off',
    keep: 'Keep it on',
  },
  done: '{name} is off.',
} as const;

export const ZONE_ON_COPY = {
  heading: 'This zone is off',
  intro: 'No address pays its fee until it is switched on again.',
  button: 'Switch on',
  pending: 'Switching on…',
  done: '{name} is on again.',
} as const;

export const ZONE_FORM_ERRORS = {
  invalid: 'Something in the form is not right. Reload the page and try again.',
  name: 'Enter the zone’s name, up to 80 characters.',
  nameBnTooLong: 'The Bangla name can be at most 80 characters.',
  fee: 'Enter the delivery fee in taka, up to 1,000,000, such as 60. Enter 0 for free delivery.',
  freeFrom:
    'Enter the basket amount in taka, more than 0 and up to 1,000,000, such as 1500, or leave it empty.',
  placeNotAdded:
    '{place} is chosen but not added. Press “Add place”, or set the division back to “Choose”.',
} as const;
