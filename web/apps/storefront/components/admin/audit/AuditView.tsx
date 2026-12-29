import type { AuditEntry, AuditNames } from '../../../lib/admin/audit/api';
import { AUDIT_COPY } from '../../../lib/admin/audit/copy';
import { auditHref, type AuditQuery, isBackwards } from '../../../lib/admin/audit/query';
import type { Loaded } from '../../../lib/admin/orders/api';
import { countLabel } from '../../../lib/admin/plural';
import type { Paged } from '../../../lib/admin/stock/api';
import { Pagination } from '../Pagination';
import { EmptyList, LoadFailed } from '../stock/parts';
import { AuditFilters } from './AuditFilters';
import { AuditRow } from './AuditRow';

interface Props {
  query: AuditQuery;
  result: Loaded<Paged<AuditEntry>>;
  names: AuditNames;
}

const emptyText = (query: AuditQuery): string => {
  if (isBackwards(query)) {
    return AUDIT_COPY.backwards;
  }
  return auditHref(query) === auditHref({ page: 1 }) ? AUDIT_COPY.empty : AUDIT_COPY.noMatch;
};

function Results({ query, result, names }: Props) {
  if (!result.ok) {
    return <LoadFailed message={AUDIT_COPY.loadError} retryHref={auditHref(query)} />;
  }
  const { items, meta } = result.data;
  if (items.length === 0) {
    return (
      <EmptyList
        message={emptyText(query)}
        firstPageHref={meta.totalItems > 0 ? auditHref({ ...query, page: 1 }) : undefined}
      />
    );
  }
  return (
    <div className="space-y-4">
      <ol className="space-y-1.5">
        {items.map((entry) => (
          <AuditRow key={entry.id} entry={entry} names={names.byId} />
        ))}
      </ol>
      <Pagination page={query.page} meta={meta} hrefOf={(page) => auditHref({ ...query, page })} />
    </div>
  );
}

/** Everything staff changed, newest first, twenty to a page. */
export function AuditView({ query, result, names }: Props) {
  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <div className="space-y-1">
        <div className="flex flex-wrap items-baseline gap-x-3">
          <h1 className="font-display text-3xl font-semibold text-ink">{AUDIT_COPY.title}</h1>
          {result.ok ? (
            <p className="text-sm text-subtle">
              {countLabel(AUDIT_COPY.count, result.data.meta.totalItems)}
            </p>
          ) : null}
        </div>
        <p className="text-sm text-subtle">{AUDIT_COPY.intro}</p>
        <p className="max-w-3xl text-sm text-subtle">{AUDIT_COPY.elsewhere}</p>
      </div>
      <AuditFilters query={query} people={names.people} />
      <Results query={query} result={result} names={names} />
    </div>
  );
}
