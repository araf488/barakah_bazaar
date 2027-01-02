import type {
  PaymentTransaction,
  RefundProgress,
  TransactionDirection,
  TransactionStatus,
} from './api';

// The words of the staff payment screens.

export const DIRECTION_LABELS: Readonly<Record<TransactionDirection, string>> = {
  CHARGE: 'Payment',
  REFUND: 'Refund',
};

export const TRANSACTION_STATUS_LABELS: Readonly<Record<TransactionStatus, string>> = {
  PENDING: 'Pending',
  CAPTURED: 'Completed',
  FAILED: 'Failed',
  CANCELLED: 'Cancelled',
};

const REFUND_PROGRESS_LABELS: Readonly<Record<RefundProgress, string>> = {
  ON_ITS_WAY: 'On its way',
  NEEDS_CHECK: 'Needs checking',
};

/** The status of a ledger row; for a refund that is not finished, whether staff must act on it. */
export const transactionStatusLabel = ({
  status,
  refundProgress,
}: Pick<PaymentTransaction, 'status' | 'refundProgress'>): string =>
  refundProgress ? REFUND_PROGRESS_LABELS[refundProgress] : TRANSACTION_STATUS_LABELS[status];

export const PAYMENT_FORM_ERRORS = {
  invalid: 'Something in the form is not right. Reload the page and try again.',
  amount: 'Enter an amount in taka, such as 1250 or 1250.50.',
  noteLong: 'Keep it to 200 characters.',
  trxIdLong: 'A refund transaction ID is at most 64 characters.',
  trxIdNotApplicable: 'Give a refund transaction ID only when the refund was made.',
} as const;

export const ORDER_PAYMENT_COPY = {
  title: 'Payment',
  method: 'Method',
  status: 'Status',
  total: 'Order total',
  captured: 'Received',
  refunded: 'Refunded',
  comingBack: 'Refund on its way',
  outstanding: 'Still owed',
  transactions: 'Transactions',
  noTransactions: 'No money has moved on this order yet.',
  loadError: 'Payments for this order could not be loaded just now.',
  cashTitle: 'Record cash collected',
  cashHint: 'What the rider brought back. Leave the amount as it is for the full balance.',
  cashAmount: 'Amount (taka)',
  cashNote: 'Note (optional)',
  cashSubmit: 'Record cash',
  cashPending: 'Recording…',
  cashDone: 'Cash recorded.',
  refundTitle: 'Refund money',
  refundHint:
    'Sends money back to the customer. An online refund goes through the payment provider and can take several days. A cash refund is only recorded here.',
  refundAmount: 'Amount (taka)',
  refundAmountHint: 'Leave empty to refund everything received.',
  refundReason: 'Reason (optional)',
  refundSubmit: 'Refund',
  refundConfirm: 'Refund {amount} to the customer?',
  refundAll: 'Refund everything received to the customer?',
  refundYes: 'Yes, refund',
  refundKeep: 'Go back',
  refundPending: 'Refunding…',
  refundDone: 'Refund recorded.',
  refundAccepted:
    'The provider accepted the refund and it is on its way. It is marked completed here once the money has gone back.',
} as const;

export const LEDGER_COPY = {
  title: 'Payments',
  intro: 'Every payment and refund, newest first.',
  statusLabel: 'Status',
  kindLabel: 'Kind',
  allStatuses: 'Any status',
  allDirections: 'Payments and refunds',
  apply: 'Apply',
  stuckClaims: 'Refunds to check',
  followedClaims: 'Refunds on their way',
  stuckHint:
    'This refund did not finish by itself. Look the payment up in the {provider} merchant portal before settling it.',
  empty: 'No transactions match.',
  loadError: 'The ledger could not be loaded just now.',
  retry: 'Try again',
  order: 'Order',
  reference: 'Reference {reference}',
  transaction: 'Transaction {id}',
  previous: 'Previous page',
  next: 'Next page',
  pageOf: 'Page {page} of {pages}',
  resolveTitle: 'Settle this refund',
  resolveRefunded: '{provider} refunded it',
  resolveNotRefunded: '{provider} did not refund it (try again automatically)',
  resolveTrxId: 'Refund transaction ID (optional)',
  resolveSubmit: 'Settle refund',
  resolvePending: 'Settling…',
  resolveDone: 'Refund settled.',
  outcome: 'What does the {provider} portal show?',
} as const;

/** A sentence of the ledger with its blanks filled in. */
export const fillCopy = (template: string, values: Record<string, string | number>): string =>
  Object.entries(values).reduce(
    (text, [key, value]) => text.replaceAll(`{${key}}`, String(value)),
    template,
  );
