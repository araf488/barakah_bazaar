'use client';

import { useState } from 'react';

import type { Customer } from '../../../lib/admin/customers/api';
import { fill } from '../../../lib/admin/plural';
import { type AccountRole, isStaffRole } from '../../../lib/admin/roles';
import { changeRoleAction } from '../../../lib/admin/staff/actions';
import { nameOf, ROLE_COPY, roleLabel } from '../../../lib/admin/staff/copy';
import { ACCOUNT_ROLES, pagesFor } from '../../../lib/admin/staff/rules';
import { ConfirmAction, type ConfirmStep } from '../ConfirmAction';
import { AdminSelect } from '../fields';

type Account = Pick<Customer, 'id' | 'fullName' | 'email' | 'role'> & { emailVerified: boolean };

/** What a role opens, said under the choice before it is made. */
export const opensText = (role: AccountRole): string => {
  const pages = pagesFor(role);
  return pages.length > 0
    ? fill(ROLE_COPY.opens, { pages: pages.join(', ') })
    : ROLE_COPY.opensNothing;
};

const confirmStep = (account: Account, role: AccountRole): ConfirmStep => {
  const isUnproved = isStaffRole(role) && !account.emailVerified;
  const warnings = [
    isUnproved ? ROLE_COPY.unconfirmed : null,
    role === 'SUPER_ADMIN' ? ROLE_COPY.superAdmin : null,
    ROLE_COPY.signedOut,
  ];
  return {
    question: fill(isStaffRole(role) ? ROLE_COPY.toStaff : ROLE_COPY.toCustomer, {
      name: nameOf(account),
      role: roleLabel(role),
    }),
    warning: warnings.filter(Boolean).join(' '),
    button: ROLE_COPY.confirmButton,
    keep: ROLE_COPY.keep,
  };
};

/** Gives an account another role: a customer their first staff one, or staff a different one. */
export function RoleForm({ account }: { account: Account }) {
  const [role, setRole] = useState<AccountRole>();
  const isStaff = isStaffRole(account.role);
  const options = ACCOUNT_ROLES.filter((known) => known !== account.role).map((value) => ({
    value,
    label: roleLabel(value),
  }));
  return (
    <ConfirmAction
      heading={isStaff ? ROLE_COPY.heading : ROLE_COPY.promoteHeading}
      intro={isStaff ? ROLE_COPY.intro : ROLE_COPY.promoteIntro}
      button={ROLE_COPY.button}
      pending={ROLE_COPY.pending}
      disabled={!role}
      confirm={confirmStep(account, role ?? 'CUSTOMER')}
      done={fill(ROLE_COPY.done, { name: nameOf(account), role: role ? roleLabel(role) : '' })}
      action={changeRoleAction}
      fields={{ id: account.id, from: account.role, role: role ?? '' }}
    >
      <AdminSelect
        label={ROLE_COPY.label}
        name="choice"
        options={options}
        placeholder={ROLE_COPY.placeholder}
        hint={role ? opensText(role) : undefined}
        onChange={(value) => setRole(ACCOUNT_ROLES.find((known) => known === value))}
        className="max-w-sm"
      />
    </ConfirmAction>
  );
}
