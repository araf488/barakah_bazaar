import Form from 'next/form';
import Link from 'next/link';

import type { Person } from '../../../lib/admin/audit/api';
import { AUDIT_COPY } from '../../../lib/admin/audit/copy';
import {
  AUDIT_PARAMS,
  AUDIT_PATH,
  auditHref,
  type AuditQuery,
} from '../../../lib/admin/audit/query';
import { WHAT_GROUPS } from '../../../lib/admin/audit/what';
import { FilterButton } from '../dashboard/FilterButton';
import { AdminInput, AdminSelect, QUIET_BUTTON } from '../fields';

/** Narrows the log by who, what and when. A form that sets the address, so it can be shared. */
export function AuditFilters({ query, people }: { query: AuditQuery; people: readonly Person[] }) {
  const { who, what, record, from, to } = query;
  const staff = people.map(({ id, name }) => ({ value: id, label: name }));
  const isListed = !who || staff.some(({ value }) => value === who);
  const address = auditHref({ ...query, page: 1 });
  return (
    <div className="space-y-3">
      <Form
        // The controls are uncontrolled: a changed address must draw them again from its values.
        key={address}
        action={AUDIT_PATH}
        prefetch={false}
        className="grid gap-4 rounded-2xl border border-border bg-white p-4 sm:grid-cols-2 lg:grid-cols-4"
      >
        {record ? <input type="hidden" name={AUDIT_PARAMS.record} value={record} /> : null}
        <AdminSelect
          label={AUDIT_COPY.who}
          name={AUDIT_PARAMS.who}
          placeholder={AUDIT_COPY.everyone}
          defaultValue={who}
          options={isListed ? staff : [...staff, { value: who, label: AUDIT_COPY.someone }]}
          className="min-w-0"
        />
        <AdminSelect
          label={AUDIT_COPY.what}
          name={AUDIT_PARAMS.what}
          placeholder={AUDIT_COPY.everything}
          defaultValue={what}
          options={WHAT_GROUPS}
          className="min-w-0"
        />
        <AdminInput
          label={AUDIT_COPY.from}
          name={AUDIT_PARAMS.from}
          type="date"
          defaultValue={from}
          className="min-w-0"
        />
        <AdminInput
          label={AUDIT_COPY.to}
          name={AUDIT_PARAMS.to}
          type="date"
          defaultValue={to}
          className="min-w-0"
        />
        <div className="flex flex-wrap gap-2 sm:col-span-2 lg:col-span-4">
          <FilterButton />
          {address === AUDIT_PATH ? null : (
            <Link href={AUDIT_PATH} prefetch={false} className={QUIET_BUTTON}>
              {AUDIT_COPY.clear}
            </Link>
          )}
        </div>
      </Form>
      {record ? (
        <p className="flex flex-wrap items-center gap-x-3 text-sm text-ink">
          {AUDIT_COPY.oneRecord}
          <Link
            href={auditHref({ ...query, page: 1, record: undefined })}
            prefetch={false}
            className="inline-flex min-h-11 items-center font-semibold text-brand underline underline-offset-4"
          >
            {AUDIT_COPY.allRecords}
          </Link>
        </p>
      ) : null}
    </div>
  );
}
