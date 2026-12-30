import { UNREACHABLE_STATUS } from '../auth/api';

// What every staff write answers, and how a refusal becomes the sentence on screen.

/** A staff action's outcome. `at` changes on every answer, so the same message announces again. */
export type StaffActionState =
  | { status: 'idle' }
  | { status: 'done'; at: number; message?: string }
  | { status: 'error'; message: string; at: number };

export const IDLE: StaffActionState = { status: 'idle' };

const STATUS_BAD_REQUEST = 400;
const STATUS_UNAUTHORIZED = 401;
const STATUS_FORBIDDEN = 403;
const STATUS_NOT_FOUND = 404;
const STATUS_CONFLICT = 409;
const STATUS_TOO_MANY = 429;
const STATUS_BAD_GATEWAY = 502;

export const STAFF_CALL_ERRORS = {
  signedOut: 'Your session has ended. Sign in again to continue.',
  forbidden: 'Your role cannot do this.',
  notFound: 'This record no longer exists. Reload the page.',
  refused: 'That could not be done. Reload the page and check the details.',
  tooMany: 'Too many attempts. Wait a minute and try again.',
  unavailable: 'The server cannot be reached right now. Try again in a moment.',
} as const;

/**
 * The API's own words are kept for the refusals that carry the reason (400, 409, 502): its
 * staff-facing messages are English, like the portal, and say exactly what to fix ("A refund
 * cannot exceed the amount captured."). Every other refusal gets a fixed sentence.
 */
const EXPLAINED = new Set([STATUS_BAD_REQUEST, STATUS_CONFLICT, STATUS_BAD_GATEWAY]);

const FIXED: Readonly<Record<number, string>> = {
  [STATUS_UNAUTHORIZED]: STAFF_CALL_ERRORS.signedOut,
  [STATUS_FORBIDDEN]: STAFF_CALL_ERRORS.forbidden,
  [STATUS_NOT_FOUND]: STAFF_CALL_ERRORS.notFound,
  [STATUS_TOO_MANY]: STAFF_CALL_ERRORS.tooMany,
  [UNREACHABLE_STATUS]: STAFF_CALL_ERRORS.unavailable,
};

/** The sentence for a refused staff call. */
export const staffErrorOf = (status: number, message: string | null): string => {
  if (EXPLAINED.has(status)) {
    return message ?? STAFF_CALL_ERRORS.refused;
  }
  return FIXED[status] ?? STAFF_CALL_ERRORS.unavailable;
};

export const staffError = (message: string): StaffActionState => ({
  status: 'error',
  message,
  at: Date.now(),
});

/** Done; `message` replaces the form's usual words when this time they would not be quite true. */
export const staffDone = (message?: string): StaffActionState => ({
  status: 'done',
  at: Date.now(),
  ...(message ? { message } : {}),
});
