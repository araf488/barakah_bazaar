import { ordersHref } from '../orders/query';
import { ledgerHref, STUCK_CLAIMS } from '../payments/query';
import type { StaffRole } from '../roles';
import type { Problems } from './api';
import { canOpenOrders } from './rules';

export interface ProblemRow {
  key: keyof Problems;
  count: number;
  /** The page where it is handled, or `null` when there is none this role may open. */
  href: string | null;
}

/** Each problem in the order it is shown, with its page. Undelivered messages have none yet. */
const PROBLEM_PAGES: readonly { key: keyof Problems; href: string | null }[] = [
  { key: 'unconfirmed', href: ordersHref({ page: 1, status: 'PLACED' }) },
  { key: 'heldPayments', href: ordersHref({ page: 1, paymentHeld: true }) },
  { key: 'pickingTooLong', href: ordersHref({ page: 1, status: 'PICKING' }) },
  { key: 'dispatchedTooLong', href: ordersHref({ page: 1, status: 'DISPATCHED' }) },
  { key: 'unpaidOnline', href: ordersHref({ page: 1, status: 'PLACED' }) },
  { key: 'stuckRefunds', href: ledgerHref(STUCK_CLAIMS) },
  { key: 'failedMessages', href: null },
];

/** The problems there are, zeros left out. Orders and payments open for the same roles. */
export const problemRows = (problems: Problems, role: StaffRole): ProblemRow[] =>
  PROBLEM_PAGES.map(({ key, href }) => ({
    key,
    count: problems[key] ?? 0,
    href: canOpenOrders(role) ? href : null,
  })).filter((row) => row.count > 0);
