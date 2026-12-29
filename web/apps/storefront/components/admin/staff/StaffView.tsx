import { MailPlus } from 'lucide-react';
import Link from 'next/link';

import { CUSTOMER_SEARCH_MAX_LENGTH } from '../../../lib/admin/customers/rules';
import type { Loaded } from '../../../lib/admin/orders/api';
import { countLabel } from '../../../lib/admin/plural';
import { ROLE_LABELS, STAFF_ROLES } from '../../../lib/admin/roles';
import type { StaffListQuery, StaffMember } from '../../../lib/admin/staff/api';
import { nameOf, STAFF_COPY } from '../../../lib/admin/staff/copy';
import {
  INVITATIONS_PATH,
  STAFF_PATH,
  staffHref,
  staffMemberPath,
} from '../../../lib/admin/staff/query';
import type { Paged } from '../../../lib/admin/stock/api';
import { PRIMARY_LINK } from '../fields';
import { FilterChips } from '../FilterChips';
import { Pagination } from '../Pagination';
import { SearchForm } from '../SearchForm';
import { EmptyList, LoadFailed, Pill } from '../stock/parts';
import { StaffTabs } from './StaffTabs';

function StaffRow({ member, isSelf }: { member: StaffMember; isSelf: boolean }) {
  return (
    <li>
      <Link
        href={staffMemberPath(member.id)}
        className="grid min-h-11 gap-x-4 gap-y-0.5 rounded-xl border border-border bg-white px-4 py-2.5 transition-colors hover:border-brand sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center"
      >
        <span className="min-w-0">
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="min-w-0 text-sm font-semibold break-words text-ink">
              {nameOf(member)}
            </span>
            {isSelf ? <Pill tone="quiet">{STAFF_COPY.you}</Pill> : null}
            {member.isActive ? null : <Pill tone="bad">{STAFF_COPY.disabled}</Pill>}
          </span>
          {member.fullName ? (
            <span dir="ltr" className="block text-sm break-all text-subtle">
              {member.email}
            </span>
          ) : null}
        </span>
        <span className="text-sm text-ink">{ROLE_LABELS[member.role]}</span>
      </Link>
    </li>
  );
}

function Results({
  query,
  result,
  selfId,
}: {
  query: StaffListQuery;
  result: Loaded<Paged<StaffMember>>;
  selfId: string;
}) {
  if (!result.ok) {
    return <LoadFailed message={STAFF_COPY.loadError} retryHref={staffHref(query)} />;
  }
  const { items, meta } = result.data;
  if (items.length === 0) {
    return (
      <EmptyList
        message={STAFF_COPY.empty}
        firstPageHref={meta.totalItems > 0 ? staffHref({ ...query, page: 1 }) : undefined}
      />
    );
  }
  return (
    <div className="space-y-4">
      <ul className="space-y-1.5">
        {items.map((member) => (
          <StaffRow key={member.id} member={member} isSelf={member.id === selfId} />
        ))}
      </ul>
      <Pagination page={query.page} meta={meta} hrefOf={(page) => staffHref({ ...query, page })} />
    </div>
  );
}

/** Everyone with a staff role, newest first: search, role, pages of twenty. */
export function StaffView({
  query,
  result,
  selfId,
}: {
  query: StaffListQuery;
  result: Loaded<Paged<StaffMember>>;
  /** Whoever is looking: their own account cannot be changed here. */
  selfId: string;
}) {
  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-baseline gap-x-3">
          <h1 className="font-display text-3xl font-semibold text-ink">{STAFF_COPY.title}</h1>
          {result.ok ? (
            <p className="text-sm text-subtle">
              {countLabel(STAFF_COPY.count, result.data.meta.totalItems)}
            </p>
          ) : null}
        </div>
        <Link href={INVITATIONS_PATH} className={PRIMARY_LINK}>
          <MailPlus aria-hidden="true" size={16} />
          {STAFF_COPY.invite}
        </Link>
      </div>
      <StaffTabs current="staff" />
      <SearchForm
        id="staff-search"
        path={STAFF_PATH}
        label={STAFF_COPY.searchLabel}
        hint={STAFF_COPY.searchHint}
        value={query.search}
        maxLength={CUSTOMER_SEARCH_MAX_LENGTH}
        keep={{ name: 'role', value: query.role }}
        clearHref={staffHref({ page: 1, role: query.role })}
      />
      <FilterChips
        label={STAFF_COPY.filter}
        chips={[undefined, ...STAFF_ROLES].map((role) => ({
          label: role ? ROLE_LABELS[role] : STAFF_COPY.all,
          href: staffHref({ page: 1, role, search: query.search }),
          current: query.role === role,
        }))}
      />
      <Results query={query} result={result} selfId={selfId} />
    </div>
  );
}
