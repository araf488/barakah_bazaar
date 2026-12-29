/**
 * Bangladeshi mobile numbers.
 *
 * Two forms are accepted from clients — the local `01XXXXXXXXX` everyone types
 * and the E.164 `+8801XXXXXXXXX` — and exactly one form is ever stored. The
 * custom OTP flow will look numbers up by the stored value, so a row written
 * in the local form would simply never be found.
 *
 * `1[3-9]` is the issued operator-prefix range; `011`/`012` are not allocated.
 */
export const BANGLADESH_MOBILE_PATTERN = /^(?:\+8801|01)[3-9]\d{8}$/;

/** Digits in a Bangladeshi mobile number after the country code. */
const NATIONAL_NUMBER_LENGTH = 10;

/** Text a phone number can be written in: digits, spaces, plus, dashes and brackets. */
const PHONE_SHAPED = /^[\d\s+()-]+$/;

/**
 * Fewest digits a search needs before it also matches phone numbers. Fewer would match nearly
 * every record (every number starts +880), which helps nobody find one.
 */
const MIN_SEARCH_DIGITS = 4;

export const BangladeshPhone = {
  isValid(value: string): boolean {
    return BANGLADESH_MOBILE_PATTERN.test(value.trim());
  },

  /**
   * Returns the E.164 form. Assumes `isValid` already passed — callers run it
   * through `@Matches(BANGLADESH_MOBILE_PATTERN)` on the DTO first.
   */
  normalize(value: string): string {
    const digits = value.trim().replace(/\D/g, '');
    return `+880${digits.slice(-NATIONAL_NUMBER_LENGTH)}`;
  },

  /**
   * What to look for inside the stored numbers when staff search for `text`, or `null` when it is
   * not shaped like a phone number ("BB-2026" is not) or is too short to narrow anything. Numbers
   * are stored as +8801…, so leading zeros go: "01712 345678" finds "+8801712345678".
   */
  searchDigits(text: string): string | null {
    const digits = text.replace(/\D/g, '').replace(/^0+/, '');
    return PHONE_SHAPED.test(text) && digits.length >= MIN_SEARCH_DIGITS ? digits : null;
  },
} as const;
