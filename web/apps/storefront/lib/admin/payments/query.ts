import type { LedgerQuery, RefundProgress, TransactionDirection, TransactionStatus } from './api';

export const ADMIN_PAYMENTS_PATH = '/admin/payments';

export const TRANSACTION_STATUSES: readonly TransactionStatus[] = [
  'PENDING',
  'CAPTURED',
  'FAILED',
  'CANCELLED',
];

export const DIRECTIONS: readonly TransactionDirection[] = ['CHARGE', 'REFUND'];

const REFUND_PROGRESSES: readonly RefundProgress[] = ['ON_ITS_WAY', 'NEEDS_CHECK'];

const UNFINISHED_REFUNDS = { page: 1, status: 'PENDING', direction: 'REFUND' } as const;

/** The ledger filter that lists the refunds only a person can finish (payment README, R18). */
export const STUCK_CLAIMS: LedgerQuery = { ...UNFINISHED_REFUNDS, refundProgress: 'NEEDS_CHECK' };

/** The ledger filter that lists the refunds the provider is still working on. */
export const FOLLOWED_CLAIMS: LedgerQuery = { ...UNFINISHED_REFUNDS, refundProgress: 'ON_ITS_WAY' };

type Params = Record<string, string | string[] | undefined>;

const first = (value: string | string[] | undefined): string =>
  (Array.isArray(value) ? value[0] : value)?.trim() ?? '';

/** The ledger's filters from its address; anything unreadable is left out. */
export const parseLedgerQuery = (params: Params | undefined): LedgerQuery => {
  const page = Number.parseInt(first(params?.page), 10);
  const status = first(params?.status) as TransactionStatus;
  const direction = first(params?.direction) as TransactionDirection;
  const refundProgress = first(params?.refundProgress) as RefundProgress;
  return {
    page: Number.isInteger(page) && page > 1 ? page : 1,
    ...(TRANSACTION_STATUSES.includes(status) ? { status } : {}),
    ...(DIRECTIONS.includes(direction) ? { direction } : {}),
    ...(REFUND_PROGRESSES.includes(refundProgress) ? { refundProgress } : {}),
  };
};

export interface LedgerHrefQuery {
  page: number;
  status?: TransactionStatus | undefined;
  direction?: TransactionDirection | undefined;
  refundProgress?: RefundProgress | undefined;
}

export const ledgerHref = (query: LedgerHrefQuery): string => {
  const params = new URLSearchParams();
  if (query.status) {
    params.set('status', query.status);
  }
  if (query.direction) {
    params.set('direction', query.direction);
  }
  if (query.refundProgress) {
    params.set('refundProgress', query.refundProgress);
  }
  if (query.page > 1) {
    params.set('page', String(query.page));
  }
  const text = params.toString();
  return text ? `${ADMIN_PAYMENTS_PATH}?${text}` : ADMIN_PAYMENTS_PATH;
};
