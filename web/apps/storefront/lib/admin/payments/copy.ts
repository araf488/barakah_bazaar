import type { TransactionDirection, TransactionStatus } from './api';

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

export const PAYMENT_FORM_ERRORS = {
  invalid: 'Something in the form is not right. Reload the page and try again.',
  amount: 'Enter an amount in taka, such as 1250 or 1250.50.',
  noteLong: 'Keep it to 200 characters.',
  trxIdLong: 'A bKash transaction ID is at most 64 characters.',
  trxIdNotApplicable: 'Give a refund transaction ID only when the refund was made.',
} as const;

export const ORDER_PAYMENT_COPY = {
  title: 'Payment',
  method: 'Method',
  status: 'Status',
  total: 'Order total',
  captured: 'Received',
  refunded: 'Refunded',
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
    'Sends money back to the customer. A bKash refund goes through bKash; a cash refund is recorded only.',
  refundAmount: 'Amount (taka, empty for everything received)',
  refundReason: 'Reason (optional)',
  refundSubmit: 'Refund',
  refundConfirm: 'Refund {amount} to the customer?',
  refundAll: 'Refund everything received to the customer?',
  refundYes: 'Yes, refund',
  refundKeep: 'Go back',
  refundPending: 'Refunding…',
  refundDone: 'Refund recorded.',
} as const;

export const LEDGER_COPY = {
  title: 'Payments',
  intro: 'Every payment and refund, newest first.',
  statusLabel: 'Status',
  kindLabel: 'Kind',
  allStatuses: 'Any status',
  allDirections: 'Payments and refunds',
  apply: 'Apply',
  stuckClaims: 'Stuck bKash refunds',
  stuckHint:
    'A bKash refund left pending after an unclear answer. Look the transaction up in the bKash merchant portal before settling it.',
  empty: 'No transactions match.',
  loadError: 'The ledger could not be loaded just now.',
  retry: 'Try again',
  order: 'Order',
  reference: 'bKash reference {reference}',
  transaction: 'Transaction {id}',
  previous: 'Previous page',
  next: 'Next page',
  pageOf: 'Page {page} of {pages}',
  resolveTitle: 'Settle this refund',
  resolveRefunded: 'bKash refunded it',
  resolveNotRefunded: 'bKash did not refund it (try again automatically)',
  resolveTrxId: 'bKash refund transaction ID (optional)',
  resolveSubmit: 'Settle refund',
  resolvePending: 'Settling…',
  resolveDone: 'Refund settled.',
  outcome: 'What does the bKash portal show?',
} as const;
