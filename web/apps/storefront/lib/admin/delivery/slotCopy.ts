// The words of the delivery slot pages. English only, like the rest of the portal.

export const SLOTS_COPY = {
  title: 'Delivery slots',
  count: { one: '{count} slot', other: '{count} slots' },
  add: 'Add a slot',
  addFor: 'Add a slot for {hub}',
  intro:
    'The delivery times customers can choose at checkout, for the hub that packs their order. Times are Dhaka time.',
  loadError: 'The delivery slots could not be loaded just now.',
  noHubs: 'No hubs yet. Warehouse staff add the first one under Stock.',
  noneOn: 'No slot is on, so customers of this hub can only order with no preferred time.',
  hubClosed: 'Hub closed',
  on: 'On',
  off: 'Off',
  cold: 'Cold transport',
  everyDay: 'Every day',
  capacity: { one: '{count} order a day', other: '{count} orders a day' },
  closes: 'Ordering closes {time} before it starts',
  closesAtStart: 'Ordering stays open until it starts',
  open: { one: '{count} order to deliver', other: '{count} orders to deliver' },
} as const;

export const SLOT_COPY = {
  back: 'All slots',
  newTitle: 'Add a slot',
  newIntro: 'Customers can choose it as soon as it is added.',
  noOpenHub:
    'No hub is open, so there is nowhere to deliver from. Warehouse staff open hubs under Stock.',
  loadError: 'This slot could not be loaded just now.',
  nameHeading: 'Name',
  nameEn: 'Name in English',
  nameHint: 'Only staff see it, such as Morning. Customers see the time.',
  nameBn: 'Name in Bangla (optional)',
  whenHeading: 'Where and when',
  hub: 'Hub',
  hubPlaceholder: 'Choose the hub',
  hubClosedOption: '{name} (closed)',
  start: 'Starts',
  end: 'Ends',
  endHint: '12:00 am is midnight at the end of the day.',
  days: 'Days',
  ordersHeading: 'Orders',
  capacity: 'Orders it can take in a day',
  capacityHint: 'Lowering it does not cancel orders already in it.',
  cutoff: 'Ordering closes, in minutes before it starts',
  cutoffHint: '60 closes a 9 am slot at 8 am. 0 keeps ordering open until it starts.',
  cold: 'The van keeps chilled and frozen items cold',
  coldHint: 'Without it, a basket with a chilled or frozen item cannot choose this slot.',
  create: 'Add slot',
  creating: 'Adding…',
  save: 'Save slot',
  saving: 'Saving…',
  saved: 'Slot saved.',
} as const;

/** The part of a slot its open orders were promised. */
export const PROMISE_COPY = {
  heading: 'Promised to customers',
  intro: {
    one: '{count} order in this slot is still to be delivered, so this cannot change until it is. To deliver at another time, switch the slot off below and add a new one.',
    other:
      '{count} orders in this slot are still to be delivered, so this cannot change until they are. To deliver at another time, switch the slot off below and add a new one.',
  },
  hub: 'Hub',
  time: 'Time',
  days: 'Days',
  cold: 'Cold transport',
  coldYes: 'Yes',
} as const;

export const SLOT_OFF_COPY = {
  heading: 'Switch this slot off',
  intro:
    'Customers can no longer choose it. Orders already in it are still to be delivered at its time. It can be switched on again at any time.',
  button: 'Switch off',
  pending: 'Switching off…',
  confirm: {
    question: 'Switch {name} off?',
    warning: 'It disappears from checkout at once.',
    button: 'Yes, switch it off',
    keep: 'Keep it on',
  },
  done: '{name} is off.',
} as const;

export const SLOT_ON_COPY = {
  heading: 'This slot is off',
  intro: 'Customers cannot choose it until it is switched on again.',
  button: 'Switch on',
  pending: 'Switching on…',
  done: '{name} is on again.',
} as const;

export const SLOT_FORM_ERRORS = {
  invalid: 'Something in the form is not right. Reload the page and try again.',
  hub: 'Choose the hub.',
  name: 'Enter the slot’s name, up to 80 characters.',
  nameBnTooLong: 'The Bangla name can be at most 80 characters.',
  times: 'Enter when the slot starts and when it ends.',
  endBeforeStart: 'The slot must end after it starts.',
  days: 'Choose at least one day.',
  capacity: 'Enter how many orders it can take in a day, from 1 to 10,000.',
  cutoff: 'Enter the minutes as a whole number, such as 60, or 0.',
  cutoffTooEarly:
    'Ordering would close before the day of the slot begins, so nobody could choose it on the day. Enter fewer minutes.',
} as const;
