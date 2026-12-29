export const DeliveryConstants = {
  RouteBase: 'delivery',
  AdminRouteBase: 'admin/delivery/zones',
  ZoneResourceName: 'Delivery zone',
  SlotResourceName: 'Delivery slot',
  HubResourceName: 'Warehouse',
  MaxZoneNameLength: 80,
  /** A zone with more rules than this is almost certainly modelled the wrong way round. */
  MaxRulesPerZone: 500,
  /** Highest fee or free-delivery level, in poysha: 10 lakh taka, the ceiling on a price. */
  MaxAmountPoysha: 100_000_000,
  /** Highest place in a list. Any more is a typo. */
  MaxSortOrder: 10_000,
  /** Orders one window can take in a day. More than this is a typo. */
  MaxSlotCapacity: 10_000,
  /**
   * Postgres advisory-lock key that makes zone changes take turns. Arbitrary but fixed; it must
   * never be reused by another lock.
   */
  ZoneLockKey: 7_301_002,
  MaxPageSize: 100,
  /** How far ahead delivery windows are offered. */
  SlotHorizonDays: 7,
  MaxSlotHorizonDays: 14,
  DefaultPageSize: 50,
} as const;

export const DeliveryMessages = {
  /** No zone matched and none is marked default. */
  NoZoneConfigured: 'Delivery is not available to that address yet. Please contact support.',
  /** The default zone was unmarked without naming another. */
  DefaultZoneNeeded:
    'This is the default zone, and there must always be one. Make another zone the default instead.',
  /** The default zone was switched off, or a zone that is off was made the default. */
  DefaultZoneMustBeOn:
    'The default zone must be switched on: it sets the fee for every address no other zone covers.',
  /** The place named in a rule is not in the geography dataset. */
  UnknownPlace: 'That place is not in the address dataset. Check the spelling.',
  /** A rule named a unit without naming its district. */
  UnitNeedsDistrict: 'A rule naming a unit must also name its district.',
  /** One request names the same place twice. */
  PlaceNamedTwice: 'The same place is named twice. Name each place once.',
  /** The same place is already claimed by another zone. */
  PlaceAlreadyZoned: 'That place already belongs to another delivery zone.',
  /** The chosen window has since filled or closed. */
  SlotUnavailable: 'That delivery slot is no longer available. Please choose another.',
  /** A perishable basket was sent to a window without cold transport. */
  SlotNotCold:
    'That delivery slot cannot keep chilled items cold. Please choose a cold-chain slot.',
  /** The window does not belong to the hub that will pack the order. */
  SlotWrongHub: 'That delivery slot is not offered for this order.',
  /** A window that ends before it starts. */
  SlotWindowInverted: 'A delivery window must end after it starts.',
  /** A cutoff so long the window closes before the day it runs. */
  SlotCutoffTooEarly:
    'The cutoff is longer than the time before the window opens, so it could never be booked.',
  /** {0} = orders still to be delivered in the window. */
  SlotHasOrdersTemplate:
    'Orders still to deliver in this slot: {0}. Its time, days, hub and cold transport cannot change until they are done. Switch it off and add another slot instead.',
  /** The database could not be read or written. */
  Unavailable: 'Could not load delivery pricing. Please try again.',
  /** The audit row could not be written, so the change was refused. */
  AuditTrailUnavailable: 'Could not record this change in the audit trail, so it was not applied.',
} as const;
