import { UNREACHABLE_STATUS } from './api';

/** Message keys under `auth.errors`, one per way an auth call can be refused. */
export type AuthErrorKey =
  | 'invalid'
  | 'credentials'
  | 'blocked'
  | 'code'
  | 'codeRefused'
  | 'expired'
  | 'tooMany'
  | 'unavailable';

const STATUS_TO_ERROR: Readonly<Record<number, AuthErrorKey>> = {
  400: 'invalid',
  401: 'credentials',
  403: 'blocked',
  404: 'expired',
  409: 'invalid',
  410: 'expired',
  429: 'tooMany',
  [UNREACHABLE_STATUS]: 'unavailable',
};

/**
 * Maps a refused auth call to the message the visitor sees. The API's own English messages are
 * never shown: they are not localized, and the enumeration-safe ones are deliberately vague.
 */
export const authErrorFor = (status: number): AuthErrorKey =>
  STATUS_TO_ERROR[status] ?? 'unavailable';

const BAD_REQUEST = 400;

/**
 * `authErrorFor`, for calls that redeem an emailed link or code. The API answers one 400 for an
 * unknown, expired, used or mistyped one, so that nobody can tell them apart, and the form was
 * already checked here. So a refused link is spent, while a refused code may only be mistyped.
 */
export const emailedProofErrorFor = (status: number, byLink: boolean): AuthErrorKey => {
  if (status !== BAD_REQUEST) {
    return authErrorFor(status);
  }
  return byLink ? 'expired' : 'codeRefused';
};
