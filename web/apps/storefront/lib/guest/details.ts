import type { AddressInput } from '../account/api';
import { checkAddress } from '../account/rules';
import { isEmail } from './email';

/**
 * What a shopper without an account typed at checkout, kept in an httpOnly cookie while they
 * finish the order: who takes it, where it goes, and optionally where to email about it.
 */
export const GUEST_DETAILS_COOKIE = 'bb_guest_details';

/** Long enough to finish an order, short enough not to leave an address on a shared phone. */
export const GUEST_DETAILS_MAX_AGE_SECONDS = 2 * 60 * 60;

const ENCODING = 'base64url';

export interface GuestDetails extends Omit<AddressInput, 'label'> {
  email?: string;
  /**
   * Made afresh each time the details are saved, and sent with the order: the same order sent
   * twice (a double tap, a lost answer) is placed once.
   */
  requestKey: string;
}

/**
 * base64url rather than the JSON itself: a cookie escapes every Bangla letter to nine characters,
 * and a long Bangla address would then pass the 4 KB a browser keeps.
 */
export const serializeGuestDetails = (details: GuestDetails): string =>
  Buffer.from(JSON.stringify(details)).toString(ENCODING);

const text = (value: unknown): string => (typeof value === 'string' ? value : '');

/** Reads the cookie; anything malformed or no longer valid reads as nothing typed yet. */
export const parseGuestDetails = (raw: string | undefined): GuestDetails | null => {
  if (!raw) {
    return null;
  }
  try {
    const stored = JSON.parse(Buffer.from(raw, ENCODING).toString()) as Record<string, unknown>;
    const required = {
      recipientName: text(stored.recipientName),
      phone: text(stored.phone),
      division: text(stored.division),
      district: text(stored.district),
      unit: text(stored.unit),
      addressLine: text(stored.addressLine),
      requestKey: text(stored.requestKey),
    };
    const [area, postCode, email] = [stored.area, stored.postCode, stored.email].map(text);
    if (!required.requestKey || checkAddress({ ...required, postCode: postCode ?? '' })) {
      return null;
    }
    return {
      ...required,
      ...(area ? { area } : {}),
      ...(postCode ? { postCode } : {}),
      ...(email && isEmail(email) ? { email } : {}),
      ...(stored.unlistedLocation === true ? { unlistedLocation: true } : {}),
    };
  } catch {
    return null;
  }
};
