import { BANGLADESH_MOBILE_PATTERN, normalizePhone } from '../../account/rules';
import { FULL_NAME_MAX_LENGTH } from '../../auth/rules';
import { type Parsed, refuse, text } from '../stock/forms';
import type { StaffProfileInput } from './api';
import { PROFILE_ERRORS } from './copy';

const COUNTRY_CODE = '+88';

/** A stored number the way people here write it: "+8801712345678" becomes "01712345678". */
export const typedPhone = (stored: string | null | undefined): string =>
  stored?.startsWith(COUNTRY_CODE) ? stored.slice(COUNTRY_CODE.length) : (stored ?? '');

/** A staff member's own details, checked in the order the fields appear. */
export const parseProfileForm = (form: FormData): Parsed<StaffProfileInput> => {
  const fullName = text(form, 'fullName');
  if (!fullName || fullName.length > FULL_NAME_MAX_LENGTH) {
    return refuse(PROFILE_ERRORS.name);
  }
  const phone = normalizePhone(text(form, 'phone'));
  if (phone && !BANGLADESH_MOBILE_PATTERN.test(phone)) {
    return refuse(PROFILE_ERRORS.phone);
  }
  return { ok: true, input: { fullName, phone: phone || null } };
};
