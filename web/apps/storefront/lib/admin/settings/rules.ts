import type { DurationUnit } from '../durations';

// The API's limits on the sign-in settings (src/modules/auth/settings/auth-settings.rules.ts and
// src/modules/admin/dto/auth-settings.dto.ts).

export const RENEW_MIN_MINUTES = 5;
export const RENEW_MAX_MINUTES = 120;
/** Ten years. */
export const LIFETIME_MAX_MINUTES = 5_256_000;
export const EMAIL_GRACE_MAX_HOURS = 720;
export const REUSE_MAX_SECONDS = 120;

export const LIFETIME_UNITS: readonly DurationUnit[] = ['days', 'hours', 'minutes'];
/** The API keeps this one in hours. */
export const EMAIL_GRACE_UNITS: readonly DurationUnit[] = ['days', 'hours'];

/** The form's field for each unit select: `staffIdle` has `staffIdleUnit`. */
export const unitField = (name: string): string => `${name}Unit`;
