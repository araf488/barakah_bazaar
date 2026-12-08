import type { LedgerQuery, TransactionDirection, TransactionStatus } from './api';

export const ADMIN_PAYMENTS_PATH = '/admin/payments';

export const TRANSACTION_STATUSES: readonly TransactionStatus[] = [
  'PENDING',
  'CAPTURED',
  'FAILED',
  'CANCELLED',
];

export const DIRECTIONS: readonly TransactionDirection[] = ['CHARGE', 'REFUND'];

/** The ledger filter that lists stuck automatic bKash refunds (payment README, R18). */
export const STUCK_CLAIMS: LedgerQuery = { page: 1, status: 'PENDING', direction: 'REFUND' };

type Params = Record<string, string | string[] | undefined>;

const first = (value: string | string[] | undefined): string =>
  (Array.isArray(value) ? value[0] : value)?.trim() ?? '';

/** The ledger's filters from its address; anything unreadable is left out. */
export const parseLedgerQuery = (params: Params | undefined): LedgerQuery => {
  const page = Number.parseInt(first(params?.page), 10);
  const status = first(params?.status) as TransactionStatus;
  const direction = first(params?.direction) as TransactionDirection;
  return {
    page: Number.isInteger(page) && page > 1 ? page : 1,
    ...(TRANSACTION_STATUSES.includes(status) ? { status } : {}),
    ...(DIRECTIONS.includes(direction) ? { direction } : {}),
  };
};

export interface LedgerHrefQuery {
  page: number;
  status?: TransactionStatus | undefined;
  direction?: TransactionDirection | undefined;
}

export const ledgerHref = (query: LedgerHrefQuery): string => {
  const params = new URLSearchParams();
  if (query.status) {
    params.set('status', query.status);
  }
  if (query.direction) {
    params.set('direction', query.direction);
  }
  if (query.page > 1) {
    params.set('page', String(query.page));
  }
  const text = params.toString();
  return text ? `${ADMIN_PAYMENTS_PATH}?${text}` : ADMIN_PAYMENTS_PATH;
};

/** A ledger row that is an automatic bKash refund still waiting to be settled. */
export const isStuckClaim = (row: {
  method: string;
  direction: TransactionDirection;
  status: TransactionStatus;
}): boolean => row.method === 'BKASH' && row.direction === 'REFUND' && row.status === 'PENDING';
