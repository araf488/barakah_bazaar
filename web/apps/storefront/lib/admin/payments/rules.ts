import type { StaffRole } from '../roles';

/** Only a super admin settles a stuck bKash refund claim (method-level `@Roles`). */
export const CLAIM_RESOLVE_ROLES: readonly StaffRole[] = ['SUPER_ADMIN'];

/** Longest cash note and refund reason the API keeps (`CollectCashDto`, `RefundOrderDto`). */
export const PAYMENT_NOTE_MAX_LENGTH = 200;

/** Longest bKash refund transaction id (`PaymentConstants.MaxRefundTransactionIdLength`). */
export const REFUND_TRX_ID_MAX_LENGTH = 64;
