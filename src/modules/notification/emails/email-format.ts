import { Money } from '../../../common/money/money';
import { Language } from '../../../infra/prisma/prisma-client';

const TAKA_SIGN = '৳';
/** Marks an amount taken off, as on the storefront. */
const MINUS = '−';
const MINUTES_PER_HOUR = 60;
const DHAKA_TIME_ZONE = 'Asia/Dhaka';
/** A `DATE` column and a minute of the day are already Dhaka's; UTC reads them back unchanged. */
const AS_STORED = 'UTC';

const NUMBER_LOCALE: Readonly<Record<Language, string>> = {
  [Language.EN]: 'en-US',
  [Language.BN]: 'bn-BD',
};

const DATE_LOCALE: Readonly<Record<Language, string>> = {
  [Language.EN]: 'en-GB',
  [Language.BN]: 'bn-BD',
};

/**
 * A count inside a sentence, in the reader's digits. Never for a code, which the reader copies and
 * the shop's forms read in Latin digits.
 */
export const countIn = (language: Language, value: number): string =>
  new Intl.NumberFormat(NUMBER_LOCALE[language]).format(value);

/** "৳1,250.50", or "৳১,২৫০.৫০" in Bangla, as the storefront writes prices. */
export const moneyIn = (language: Language, poysha: bigint): string =>
  TAKA_SIGN +
  new Intl.NumberFormat(NUMBER_LOCALE[language], {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Money.toTaka(poysha));

export const moneyOffIn = (language: Language, poysha: bigint): string =>
  MINUS + moneyIn(language, poysha);

/** "30 Dec 2026": the Dhaka day something happened. */
export const dateIn = (language: Language, instant: Date): string =>
  new Intl.DateTimeFormat(DATE_LOCALE[language], {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: DHAKA_TIME_ZONE,
  }).format(instant);

const clockOf = (minute: number): Date =>
  new Date(Date.UTC(2000, 0, 1, Math.floor(minute / MINUTES_PER_HOUR), minute % MINUTES_PER_HOUR));

/** "Fri, 2 Jan, 10:00 am – 12:00 pm" for a delivery window on a day. */
export const deliveryWindowIn = (
  language: Language,
  day: Date,
  { startMinute, endMinute }: { readonly startMinute: number; readonly endMinute: number },
): string => {
  const date = new Intl.DateTimeFormat(DATE_LOCALE[language], {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: AS_STORED,
  }).format(day);
  const time = new Intl.DateTimeFormat(DATE_LOCALE[language], {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
    timeZone: AS_STORED,
  }).formatRange(clockOf(startMinute), clockOf(endMinute));
  return `${date}, ${time}`;
};
