import { isDurationUnit, minutesIn } from '../durations';
import { fill } from '../plural';
import { type Parsed, refuse, text, WHOLE } from '../stock/forms';
import type { AuthSettings, AuthSettingsChange } from './api';
import { LIFETIMES_COPY, SETTINGS_ERRORS } from './copy';
import {
  EMAIL_GRACE_MAX_HOURS,
  LIFETIME_MAX_MINUTES,
  RENEW_MAX_MINUTES,
  RENEW_MIN_MINUTES,
  REUSE_MAX_SECONDS,
  unitField,
} from './rules';

// Reading the sign-in settings forms, making the API's checks first: its own words name the
// fields as the code does.

const MINUTES_PER_HOUR = 60;

/** When the settings on the page were saved, for the API to compare. Null: never saved. */
const readSeen = (form: FormData): string | null => text(form, 'updatedAt') || null;

const readWhole = (form: FormData, name: string, min: number, max: number): number | null => {
  const raw = text(form, name);
  const value = Number(raw);
  return WHOLE.test(raw) && value >= min && value <= max ? value : null;
};

/** A length of time in minutes; null when it is not one the API takes. */
const readMinutes = (form: FormData, name: string, min: number, max: number): number | null => {
  const amount = readWhole(form, name, 0, max);
  const unit = text(form, unitField(name));
  if (amount === null || !isDurationUnit(unit)) {
    return null;
  }
  const minutes = minutesIn(amount, unit);
  return minutes >= min && minutes <= max ? minutes : null;
};

interface Lifetime {
  idle: number;
  absolute: number;
}

const readLifetime = (form: FormData, who: string): Lifetime | null => {
  const idle = readMinutes(form, `${who}Idle`, 1, LIFETIME_MAX_MINUTES);
  const absolute = readMinutes(form, `${who}Absolute`, 1, LIFETIME_MAX_MINUTES);
  return idle === null || absolute === null ? null : { idle, absolute };
};

/** What is wrong between one group's times, or null. */
const lifetimeProblem = (who: string, { idle, absolute }: Lifetime, renew: number) => {
  if (idle <= renew) {
    return fill(SETTINGS_ERRORS.idleTooShort, { who, minutes: renew });
  }
  return absolute < idle ? fill(SETTINGS_ERRORS.absoluteTooShort, { who }) : null;
};

type Limits = Pick<
  AuthSettings,
  'accessTokenMinutes' | 'emailVerificationGraceHours' | 'refreshReuseGraceSeconds'
>;

const readLimits = (form: FormData): Parsed<Limits> => {
  const grace = readMinutes(form, 'emailGrace', 0, EMAIL_GRACE_MAX_HOURS * MINUTES_PER_HOUR);
  if (grace === null || grace % MINUTES_PER_HOUR !== 0) {
    return refuse(SETTINGS_ERRORS.emailGrace);
  }
  const accessTokenMinutes = readWhole(form, 'renew', RENEW_MIN_MINUTES, RENEW_MAX_MINUTES);
  if (accessTokenMinutes === null) {
    return refuse(SETTINGS_ERRORS.renew);
  }
  const refreshReuseGraceSeconds = readWhole(form, 'reuse', 0, REUSE_MAX_SECONDS);
  if (refreshReuseGraceSeconds === null) {
    return refuse(SETTINGS_ERRORS.reuse);
  }
  return {
    ok: true,
    input: {
      accessTokenMinutes,
      emailVerificationGraceHours: grace / MINUTES_PER_HOUR,
      refreshReuseGraceSeconds,
    },
  };
};

/** How long people stay signed in, the fields checked in the order they appear. */
export const parseLifetimesForm = (form: FormData): Parsed<AuthSettingsChange> => {
  const customers = readLifetime(form, 'customer');
  if (!customers) {
    return refuse(fill(SETTINGS_ERRORS.lifetime, { who: LIFETIMES_COPY.customers }));
  }
  const staff = readLifetime(form, 'staff');
  if (!staff) {
    return refuse(fill(SETTINGS_ERRORS.lifetime, { who: LIFETIMES_COPY.staff }));
  }
  const limits = readLimits(form);
  if (!limits.ok) {
    return limits;
  }
  const renew = limits.input.accessTokenMinutes;
  const problem =
    lifetimeProblem(LIFETIMES_COPY.customers, customers, renew) ??
    lifetimeProblem(LIFETIMES_COPY.staff, staff, renew);
  if (problem) {
    return refuse(problem);
  }
  return {
    ok: true,
    input: {
      ...limits.input,
      customerRefreshIdleMinutes: customers.idle,
      customerRefreshAbsoluteMinutes: customers.absolute,
      staffRefreshIdleMinutes: staff.idle,
      staffRefreshAbsoluteMinutes: staff.absolute,
      expectedUpdatedAt: readSeen(form),
    },
  };
};

/** Whether staff need two-step sign-in. Turning it off has to say that it was asked about. */
export const parseTwoStepForm = (form: FormData, isOn: boolean): Parsed<AuthSettingsChange> => ({
  ok: true,
  input: {
    staffMfaRequired: isOn,
    expectedUpdatedAt: readSeen(form),
    ...(isOn ? {} : { confirmDisableStaffMfa: true as const }),
  },
});
