import type { DurationUnit } from '../durations';
import type { AuthSettings } from './api';

// The words of the sign-in settings page. English only, like the rest of the portal.

export const SETTINGS_COPY = {
  title: 'Sign-in settings',
  intro: 'How long people stay signed in, and what staff need to get in.',
  loadError: 'The sign-in settings could not be loaded just now.',
  changed: 'Last changed {date}.',
  neverChanged: 'Nobody has changed these yet.',
  history: 'See who changed what',
  fallbacks:
    'Some saved values could not be used, so the usual ones are in force: {fields}. Save the form to keep what it shows.',
} as const;

/** Each setting named on its own, away from the form's headings. */
export const SETTING_LABELS: Readonly<Record<keyof AuthSettings, string>> = {
  customerRefreshIdleMinutes: 'Customers signed out after no use for',
  customerRefreshAbsoluteMinutes: 'Customers signed out in any case after',
  staffRefreshIdleMinutes: 'Staff signed out after no use for',
  staffRefreshAbsoluteMinutes: 'Staff signed out in any case after',
  staffMfaRequired: 'Two-step sign-in required for staff',
  emailVerificationGraceHours: 'Time to confirm an email address',
  accessTokenMinutes: 'Session renewed every',
  refreshReuseGraceSeconds: 'Session renewed twice within',
};

export const TWO_STEP_COPY = {
  heading: 'Two-step sign-in for staff',
  intro: 'After the password, staff enter a code from an app on their phone.',
  state: 'Now',
  on: 'Required for all staff',
  off: 'Optional',
  turnOn: {
    button: 'Require it for all staff',
    pending: 'Turning on…',
    confirm: {
      question: 'Require two-step sign-in, and sign out all staff?',
      warning:
        'Every staff member is signed out at once, you included. Whoever has not set it up does so when they next sign in, so have your phone with you.',
      button: 'Yes, require it',
      keep: 'Keep it optional',
    },
    // The page has gone to sign-in by then, which says it (`SIGN_IN_COPY.twoStepOn`).
    done: '',
  },
  turnOff: {
    button: 'Make it optional',
    pending: 'Turning off…',
    confirm: {
      question: 'Let staff sign in with only a password?',
      warning:
        'A stolen password is then enough to get into this portal. Staff who have set up two-step sign-in are still asked for their code.',
      button: 'Yes, a password is enough',
      keep: 'Keep it required',
    },
    done: 'Two-step sign-in is now optional for staff.',
  },
} as const;

export const LIFETIMES_COPY = {
  heading: 'How long people stay signed in',
  intro:
    'Whoever is signed in now keeps the “in any case” limit they started with. The rest applies to them too.',
  customers: 'Customers',
  staff: 'Staff',
  other: 'Other limits',
  idle: 'Signed out after no use for',
  absolute: 'Signed out in any case after',
  absoluteHint: 'However often they come back.',
  emailGrace: 'Time to confirm an email address',
  emailGraceHint:
    'A new customer can sign in for this long without confirming it. 0 means they must confirm it first.',
  renew: 'Session renewed every (minutes)',
  renewHint: '5 to 120. It happens by itself, and nobody notices.',
  reuse: 'Session renewed twice within (seconds)',
  reuseHint: '0 to 120. Allows for two tabs that renew at the same moment.',
  unitOf: '{label}: unit',
  save: 'Save',
  saving: 'Saving…',
  saved: 'Saved. It can take up to a minute to apply everywhere.',
} as const;

export const UNIT_LABELS: Readonly<Record<DurationUnit, string>> = {
  days: 'days',
  hours: 'hours',
  minutes: 'minutes',
};

export const SETTINGS_ERRORS = {
  lifetime: '{who}: enter each time as a whole number of 1 or more, up to 10 years.',
  idleTooShort:
    '{who}: the time without use must be longer than the {minutes} minutes a session is renewed in.',
  absoluteTooShort: '{who}: the “in any case” time cannot be shorter than the time without use.',
  emailGrace: 'Enter the time to confirm an email address as a whole number, up to 30 days, or 0.',
  renew: 'Enter how often a session is renewed in whole minutes, from 5 to 120.',
  reuse: 'Enter the seconds for a session renewed twice as a whole number, from 0 to 120.',
  stale:
    'Somebody else changed these settings while this page was open. Reload the page to see them, then try again.',
} as const;
