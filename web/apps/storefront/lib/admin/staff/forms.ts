import { checkEmail } from '../../auth/rules';
import { EMAIL_MAX_LENGTH } from '../customers/rules';
import { type AccountRole, STAFF_ROLES, type StaffRole } from '../roles';
import { type Parsed, refuse, text } from '../stock/forms';
import { STAFF_FORM_ERRORS } from './copy';
import { ACCOUNT_ROLES } from './rules';

// Reading the staff forms, making the API's checks first where the form can.

export const parseIdForm = (form: FormData): Parsed<{ id: string }> => {
  const id = text(form, 'id');
  return id ? { ok: true, input: { id } } : refuse(STAFF_FORM_ERRORS.invalid);
};

export interface RoleChange {
  id: string;
  role: AccountRole;
  /** The role the page showed: decides which page the account is on afterwards. */
  from: AccountRole;
}

export const parseRoleForm = (form: FormData): Parsed<RoleChange> => {
  const id = text(form, 'id');
  const roleIn = (name: string) => ACCOUNT_ROLES.find((known) => known === text(form, name));
  const role = roleIn('role');
  const from = roleIn('from');
  return id && role && from
    ? { ok: true, input: { id, role, from } }
    : refuse(STAFF_FORM_ERRORS.invalid);
};

export const parseInviteForm = (form: FormData): Parsed<{ email: string; role: StaffRole }> => {
  const email = text(form, 'email');
  if (checkEmail(email) || email.length > EMAIL_MAX_LENGTH) {
    return refuse(STAFF_FORM_ERRORS.email);
  }
  const role = STAFF_ROLES.find((known) => known === text(form, 'role'));
  return role ? { ok: true, input: { email, role } } : refuse(STAFF_FORM_ERRORS.role);
};
