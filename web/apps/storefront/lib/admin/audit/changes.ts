import { type Place, placeKey } from '../delivery/rules';
import { fill } from '../plural';
import type { AuditEntry, AuditNames, Snapshot } from './api';
import { ENTRY_COPY, PLACES_LABELS } from './copy';
import { fieldLabel, isBlank, valueText } from './values';

// What an entry of the log changed, field by field, from the two sides it was written down with.

export interface Change {
  field: string;
  label: string;
  /** Absent where that side did not have the field, as everything new has no "before". */
  before?: string;
  after?: string;
  /** Instead of the two, when there is nothing to compare: where it was, or what was noted. */
  fact?: string;
}

type Side = Readonly<Record<string, unknown>>;

/** Said by the entry itself, or changed by the system rather than by whoever did this. */
const LEFT_OUT = new Set([
  'id',
  'createdAt',
  'updatedAt',
  'lastSeenAt',
  'ratingSum',
  'ratingCount',
]);
/** What the entry's own sentence names, unless the name could not be found. */
const IN_SENTENCE = new Set(['productId', 'orderId', 'orderNumber']);
/** Where a change was made: two hubs' stock levels are told apart by it. */
const CONTEXT = new Set(['warehouseId', 'batchId']);
/** Ids that name nothing a reader knows, after everything that does. */
const LAST = new Set(['batchId', 'deviceId', 'sessionId', 'refundTransactionId']);
/** Kept with what was there before, though its name says so already. */
const NOTED_BEFORE = new Set(['healedFrom']);
const PLACES = 'rules';
const PLACES_ADDED = 'placesAdded';
const PLACES_REMOVED = 'placesRemoved';

const FIELDS_IN_SUMMARY = 3;

/** An import keeps the product and its packs apart; here they are one record. */
const sideOf = (snapshot: Snapshot): Side | null => {
  if (typeof snapshot !== 'object' || snapshot === null || Array.isArray(snapshot)) {
    return null;
  }
  const { product, ...rest } = snapshot;
  return typeof product === 'object' && product !== null ? { ...product, ...rest } : snapshot;
};

/** The same text for the same value: a list counts as the same in any order. */
const keyOf = (value: unknown): string => {
  if (isBlank(value)) {
    return '';
  }
  return Array.isArray(value)
    ? JSON.stringify(value.map((item) => JSON.stringify(item)).sort())
    : JSON.stringify(value);
};

const placesOf = (side: Side): Place[] => {
  const places = side[PLACES];
  return Array.isArray(places) ? (places as Place[]) : [];
};

/** The places a zone gained and lost. Listing all of them twice would hide the one that moved. */
const placeChanges = (before: Side, after: Side): Change[] => {
  const missingFrom = (others: Place[]) => {
    const known = new Set(others.map(placeKey));
    return (place: Place) => !known.has(placeKey(place));
  };
  const added = placesOf(after).filter(missingFrom(placesOf(before)));
  const removed = placesOf(before).filter(missingFrom(placesOf(after)));
  return [
    ...(added.length > 0
      ? [
          {
            field: PLACES_ADDED,
            label: PLACES_LABELS.added,
            fact: valueText(PLACES, added, after, {}),
          },
        ]
      : []),
    ...(removed.length > 0
      ? [
          {
            field: PLACES_REMOVED,
            label: PLACES_LABELS.removed,
            fact: valueText(PLACES, removed, before, {}),
          },
        ]
      : []),
  ];
};

type Read = (field: string, side: Side) => string;

/** A record that is only on one side, new or gone: all it held. */
const wholeRecord = (side: Side, key: 'before' | 'after', fields: string[], read: Read): Change[] =>
  fields
    .filter((field) => !isBlank(side[field]))
    .map((field) => ({ field, label: fieldLabel(field), [key]: read(field, side) }));

const fieldChange = (field: string, before: Side, after: Side, read: Read): Change[] => {
  const label = fieldLabel(field);
  if (keyOf(before[field]) === keyOf(after[field])) {
    return CONTEXT.has(field) ? [{ field, label, fact: read(field, after) }] : [];
  }
  // Written down with the change, not changed by it: the amount of a payment just recorded.
  if (!(field in before)) {
    return [{ field, label, fact: read(field, after) }];
  }
  const was = read(field, before);
  if (NOTED_BEFORE.has(field)) {
    return [{ field, label, fact: was }];
  }
  return [{ field, label, before: was, ...(field in after ? { after: read(field, after) } : {}) }];
};

export const changesOf = (
  {
    before,
    after,
    entityId,
    targetLabel,
  }: Pick<AuditEntry, 'before' | 'after' | 'entityId' | 'targetLabel'>,
  names: AuditNames['byId'],
): Change[] => {
  const was = sideOf(before);
  const is = sideOf(after);
  const isListed = (field: string) =>
    !LEFT_OUT.has(field) && !(targetLabel !== null && IN_SENTENCE.has(field));
  const fieldsOf = (side: Side): string[] =>
    Object.keys(side)
      // The entry shows its record's id already.
      .filter((field) => isListed(field) && side[field] !== entityId)
      .sort((a, b) => Number(LAST.has(a)) - Number(LAST.has(b)));
  const read: Read = (field, side) => valueText(field, side[field], side, names);
  if (was && is) {
    return fieldsOf({ ...was, ...is }).flatMap((field) =>
      field === PLACES ? placeChanges(was, is) : fieldChange(field, was, is, read),
    );
  }
  const only = is ?? was;
  return only ? wholeRecord(only, is ? 'after' : 'before', fieldsOf(only), read) : [];
};

/** Whether a line says that something changed, and not only what was noted with it. */
const isChange = ({ field, before, after }: Change): boolean =>
  field === PLACES_ADDED ||
  field === PLACES_REMOVED ||
  (before !== undefined && after !== undefined);

/** What an entry's fold says closed: "Changed: Price, Weight", or "Details" for a whole record. */
export const summaryOf = (changes: readonly Change[]): string => {
  const labels = changes.filter(isChange).map(({ label }) => label);
  if (labels.length === 0) {
    return ENTRY_COPY.details;
  }
  const shown = labels.slice(0, FIELDS_IN_SUMMARY).join(', ');
  const rest = labels.length - FIELDS_IN_SUMMARY;
  return fill(ENTRY_COPY.changed, {
    fields: rest > 0 ? fill(ENTRY_COPY.andMore, { fields: shown, count: rest }) : shown,
  });
};
