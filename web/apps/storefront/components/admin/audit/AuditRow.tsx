import { ChevronRight } from 'lucide-react';
import Link from 'next/link';

import type { AuditEntry, AuditNames } from '../../../lib/admin/audit/api';
import { type Change, changesOf, summaryOf } from '../../../lib/admin/audit/changes';
import { ENTRY_COPY } from '../../../lib/admin/audit/copy';
import { auditHref } from '../../../lib/admin/audit/query';
import { momentText } from '../../../lib/admin/audit/values';
import { describeActivity } from '../../../lib/admin/dashboard/activity';
import { fill } from '../../../lib/admin/plural';
import { roleLabel } from '../../../lib/admin/staff/copy';

const VALUE = 'min-w-0 wrap-anywhere whitespace-pre-line text-ink';
const LABEL = 'text-subtle';

/** One field: its two sides next to each other, or its one value when there is only one to show. */
function ChangeRow({ change, isWhole }: { change: Change; isWhole: boolean }) {
  const { label, before, after, fact } = change;
  const only = fact ?? (isWhole ? (after ?? before) : undefined);
  return (
    <div className="grid gap-x-4 gap-y-0.5 py-2 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)_minmax(0,3fr)]">
      <dt className="font-semibold text-ink">{label}</dt>
      {only === undefined ? (
        <>
          <dd className={VALUE}>
            <span className={LABEL}>{ENTRY_COPY.before}: </span>
            {before}
          </dd>
          <dd className={VALUE}>
            <span className={LABEL}>{ENTRY_COPY.after}: </span>
            {after ?? ENTRY_COPY.unknown}
          </dd>
        </>
      ) : (
        <dd className={`${VALUE} sm:col-span-2`}>{only}</dd>
      )}
    </div>
  );
}

function Trace({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-wrap gap-x-2">
      <dt>{label}</dt>
      <dd dir="ltr" className="min-w-0 wrap-anywhere">
        {value}
      </dd>
    </div>
  );
}

/** Whose sentence it is, what was done, and folded away: each field before and after. */
export function AuditRow({ entry, names }: { entry: AuditEntry; names: AuditNames['byId'] }) {
  const { before, target, after } = describeActivity(entry);
  const changes = changesOf(entry, names);
  const isWhole = entry.before === null || entry.after === null;
  return (
    <li className="rounded-xl border border-border bg-white px-4 py-3 text-sm">
      <p className="wrap-anywhere text-ink">
        <span className="font-semibold">{entry.actorName}</span> {before}
        {target?.href ? (
          <Link
            href={target.href}
            prefetch={false}
            className="py-3.5 font-semibold text-brand underline-offset-4 hover:underline"
          >
            {target.text}
          </Link>
        ) : (
          target?.text
        )}
        {after}
      </p>
      <p className="text-subtle">
        <time dateTime={entry.createdAt}>{momentText(entry.createdAt)}</time>
        {fill(ENTRY_COPY.asRole, { role: roleLabel(entry.actorRole) })}
      </p>
      <details className="group">
        <summary className="flex min-h-11 w-fit max-w-full cursor-pointer list-none items-center gap-1 font-semibold text-brand underline-offset-4 hover:underline [&::-webkit-details-marker]:hidden">
          <ChevronRight
            aria-hidden="true"
            size={16}
            className="shrink-0 transition-transform group-open:rotate-90"
          />
          <span className="min-w-0 wrap-anywhere">{summaryOf(changes)}</span>
        </summary>
        <div className="space-y-3 border-t border-border pt-1 pb-1">
          {changes.length > 0 ? (
            <dl className="divide-y divide-border">
              {changes.map((change) => (
                <ChangeRow key={change.field} change={change} isWhole={isWhole} />
              ))}
            </dl>
          ) : (
            <p className="pt-2 text-ink">{isWhole ? ENTRY_COPY.nothing : ENTRY_COPY.unchanged}</p>
          )}
          <dl className="space-y-1 text-xs text-subtle">
            {entry.actorEmail ? <Trace label={ENTRY_COPY.email} value={entry.actorEmail} /> : null}
            <Trace label={ENTRY_COPY.record} value={entry.entityId} />
            {entry.requestId ? <Trace label={ENTRY_COPY.request} value={entry.requestId} /> : null}
          </dl>
          <Link
            href={auditHref({ page: 1, record: entry.entityId })}
            prefetch={false}
            className="inline-flex min-h-11 items-center font-semibold text-brand underline underline-offset-4"
          >
            {ENTRY_COPY.sameRecord}
          </Link>
        </div>
      </details>
    </li>
  );
}
