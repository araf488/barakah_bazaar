import { first, hrefOf, pageOf, type Params } from '../address';
import { isAction, isWhat } from './what';

/** The audit log's address: `/admin/audit-log?who=…&what=…&record=…&from=…&to=…&page=…`. */
export const AUDIT_PATH = '/admin/audit-log';

export const AUDIT_PARAMS = {
  who: 'who',
  what: 'what',
  record: 'record',
  from: 'from',
  to: 'to',
} as const;

/** The record sign-in settings changes are kept under. */
export const SETTINGS_WHAT = 'AuthSettings';

export const AUDIT_PAGE_SIZE = 20;
/** Longest record id the API takes. */
const RECORD_MAX_LENGTH = 64;

export interface AuditQuery {
  page: number;
  /** A staff member's id. */
  who?: string | undefined;
  /** A kind of record, or one action. */
  what?: string | undefined;
  /** One record's id. */
  record?: string | undefined;
  /** First and last day, both whole and in Dhaka: `2026-12-29`. */
  from?: string | undefined;
  to?: string | undefined;
}

const UUID = /^[\da-f]{8}-[\da-f]{4}-[1-8][\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 86_400_000;

const startOf = (day: string): Date => new Date(`${day}T00:00:00+06:00`);

/** A day that exists: `2026-02-31` would otherwise be read as 3 March. */
const isDay = (value: string): boolean => {
  const utc = new Date(`${value}T00:00:00Z`);
  return DAY.test(value) && !Number.isNaN(utc.getTime()) && utc.toISOString().startsWith(value);
};

/** The filters from the address; anything unreadable is left out. */
export const parseAuditQuery = (params: Params | undefined): AuditQuery => {
  const keep = (name: string, isKnown: (value: string) => boolean) => {
    const value = first(params?.[name]);
    return value && isKnown(value) ? { [name]: value } : {};
  };
  return {
    page: pageOf(params),
    ...keep(AUDIT_PARAMS.who, (value) => UUID.test(value)),
    ...keep(AUDIT_PARAMS.what, isWhat),
    ...keep(AUDIT_PARAMS.record, (value) => value.length <= RECORD_MAX_LENGTH),
    ...keep(AUDIT_PARAMS.from, isDay),
    ...keep(AUDIT_PARAMS.to, isDay),
  };
};

export const auditHref = ({ page, ...filters }: AuditQuery): string =>
  hrefOf(AUDIT_PATH, page, filters);

/** Whether the last day comes before the first, so that nothing can match. */
export const isBackwards = ({ from, to }: AuditQuery): boolean =>
  from !== undefined && to !== undefined && from > to;

/** What the API is asked: its `until` is the first moment that no longer counts. */
export const auditApiQuery = ({ page, who, what, record, from, to }: AuditQuery): string => {
  const params = new URLSearchParams({ page: String(page), limit: String(AUDIT_PAGE_SIZE) });
  if (who) {
    params.set('actorId', who);
  }
  if (what) {
    params.set(isAction(what) ? 'action' : 'entityType', what);
  }
  if (record) {
    params.set('entityId', record);
  }
  if (from) {
    params.set('from', startOf(from).toISOString());
  }
  if (to) {
    params.set('until', new Date(startOf(to).getTime() + DAY_MS).toISOString());
  }
  return params.toString();
};
