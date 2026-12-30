import Form from 'next/form';
import Link from 'next/link';

import { describeActivity } from '../../../lib/admin/dashboard/activity';
import type { Activity, ActivityPage, TeamMember } from '../../../lib/admin/dashboard/api';
import { ACTIVITY_COPY, KIND_LABELS } from '../../../lib/admin/dashboard/copy';
import { formatWhen } from '../../../lib/admin/dashboard/format';
import {
  ACTIVITY_KINDS,
  type DashboardRange,
  FEED_PARAMS,
  FEED_TAB,
  feedHref,
  type FeedQuery,
  overviewHref,
  RANGE_PARAM,
  TAB_PARAM,
} from '../../../lib/admin/dashboard/query';
import { ADMIN_ROUTES } from '../../../lib/admin/routes';
import { AdminSelect, QUIET_BUTTON } from '../fields';
import { FilterButton } from './FilterButton';
import { RangePending } from './RangePending';

const KIND_OPTIONS = ACTIVITY_KINDS.map((kind) => ({ value: kind, label: KIND_LABELS[kind] }));

interface FeedProps {
  range: DashboardRange;
  feed: FeedQuery;
}

/** Narrows the feed to a person and a kind. A form that sets the address, so it can be shared. */
export function ActivityFilters({
  team,
  range,
  feed,
}: FeedProps & { team: readonly TeamMember[] }) {
  const { actorId, kind } = feed;
  const people = team.map(({ id, name }) => ({ value: id, label: name }));
  const isListed = !actorId || people.some(({ value }) => value === actorId);
  return (
    <Form
      // The controls are uncontrolled: a changed address must draw them again from its values.
      key={`${actorId ?? ''}/${kind ?? ''}`}
      action={ADMIN_ROUTES.home}
      scroll={false}
      prefetch={false}
      className="flex flex-wrap items-end gap-3"
    >
      <input type="hidden" name={TAB_PARAM} value={FEED_TAB} />
      <input type="hidden" name={RANGE_PARAM} value={range} />
      <AdminSelect
        label={ACTIVITY_COPY.staff}
        name={FEED_PARAMS.actorId}
        placeholder={ACTIVITY_COPY.everyone}
        defaultValue={actorId}
        options={isListed ? people : [...people, { value: actorId, label: ACTIVITY_COPY.someone }]}
        className="min-w-0 flex-1 basis-40"
      />
      <AdminSelect
        label={ACTIVITY_COPY.kind}
        name={FEED_PARAMS.kind}
        placeholder={ACTIVITY_COPY.everything}
        defaultValue={kind}
        options={KIND_OPTIONS}
        className="min-w-0 flex-1 basis-40"
      />
      <div className="flex gap-2">
        <FilterButton />
        {actorId || kind ? (
          <Link
            href={overviewHref({ tab: FEED_TAB, range })}
            prefetch={false}
            scroll={false}
            className={QUIET_BUTTON}
          >
            {ACTIVITY_COPY.clear}
          </Link>
        ) : null}
      </div>
    </Form>
  );
}

function Entry({ activity, now }: { activity: Activity; now: Date }) {
  const { before, target, after } = describeActivity(activity);
  return (
    <li className="py-1.5 text-sm">
      <p className="[overflow-wrap:anywhere] text-ink">
        <span className="font-medium">{activity.actorName ?? ACTIVITY_COPY.unknownActor}</span>{' '}
        {before}
        {target?.href ? (
          <Link
            href={target.href}
            prefetch={false}
            className="py-3.5 font-medium text-brand underline-offset-4 hover:underline"
          >
            {target.text}
          </Link>
        ) : (
          target?.text
        )}
        {after}
      </p>
      <time dateTime={activity.at} className="text-subtle">
        {formatWhen(activity.at, now)}
      </time>
    </li>
  );
}

const emptyText = ({ actorId, kind, cursor }: FeedQuery): string => {
  if (cursor) {
    return ACTIVITY_COPY.noOlder;
  }
  return actorId || kind ? ACTIVITY_COPY.noMatch : ACTIVITY_COPY.empty;
};

/** Who did what, to what, and when: one page of it, newest first. */
export function ActivityFeed({
  page: { items, nextCursor },
  range,
  feed,
  now,
}: FeedProps & { page: ActivityPage; now: Date }) {
  return (
    <>
      {items.length === 0 ? (
        <p className="text-sm text-subtle">{emptyText(feed)}</p>
      ) : (
        <ol className="divide-y divide-border">
          {items.map((activity) => (
            <Entry key={activity.id} activity={activity} now={now} />
          ))}
        </ol>
      )}
      {feed.cursor || nextCursor ? (
        <nav
          aria-label={ACTIVITY_COPY.pages}
          className="mt-3 flex flex-wrap justify-between gap-2 border-t border-border pt-3"
        >
          {feed.cursor ? (
            <Link
              href={feedHref(range, { ...feed, cursor: undefined })}
              prefetch={false}
              className={`relative ${QUIET_BUTTON}`}
            >
              {ACTIVITY_COPY.newest}
              <RangePending />
            </Link>
          ) : null}
          {nextCursor ? (
            <Link
              href={feedHref(range, { ...feed, cursor: nextCursor })}
              prefetch={false}
              className={`relative ms-auto ${QUIET_BUTTON}`}
            >
              {ACTIVITY_COPY.older}
              <RangePending />
            </Link>
          ) : null}
        </nav>
      ) : null}
      <p className="mt-3 text-sm text-subtle">{ACTIVITY_COPY.note}</p>
    </>
  );
}
