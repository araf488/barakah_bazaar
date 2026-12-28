import Link from 'next/link';

import type { DoneToday, TeamMember } from '../../../lib/admin/dashboard/api';
import { DONE_LABELS, TEAM_NOW_COPY } from '../../../lib/admin/dashboard/copy';
import { formatWhen } from '../../../lib/admin/dashboard/format';
import { type DashboardRange, feedHref } from '../../../lib/admin/dashboard/query';
import { countLabel, fill } from '../../../lib/admin/plural';
import { ROLE_LABELS } from '../../../lib/admin/roles';

const KINDS = Object.keys(DONE_LABELS) as (keyof DoneToday)[];

/** "3 order updates, 1 payment today", leaving out whatever is zero. */
const doneText = (today: DoneToday): string => {
  const done = KINDS.filter((kind) => today[kind] > 0).map((kind) =>
    countLabel(DONE_LABELS[kind], today[kind]),
  );
  return done.length === 0
    ? TEAM_NOW_COPY.nothing
    : fill(TEAM_NOW_COPY.today, { done: done.join(', ') });
};

function LastActive({ member, now }: { member: TeamMember; now: Date }) {
  if (member.activeNow) {
    return (
      <span className="flex items-center gap-1.5 font-medium text-green-800">
        <span aria-hidden="true" className="size-2 rounded-full bg-green-700" />
        {TEAM_NOW_COPY.activeNow}
      </span>
    );
  }
  return (
    <span className="text-subtle">
      {member.lastActiveAt === null
        ? TEAM_NOW_COPY.never
        : fill(TEAM_NOW_COPY.active, { when: formatWhen(member.lastActiveAt, now) })}
    </span>
  );
}

interface TeamNowProps {
  team: readonly TeamMember[];
  range: DashboardRange;
  now: Date;
}

/** Everyone on the staff: who is here, and what each did today. A name opens their activity. */
export function TeamNowCard({ team, range, now }: TeamNowProps) {
  return (
    <ul className="-my-2 divide-y divide-border">
      {team.map((member) => (
        <li key={member.id}>
          <Link
            href={feedHref(range, { actorId: member.id })}
            prefetch={false}
            className="group block min-h-11 py-2.5 text-sm"
          >
            <span className="flex flex-wrap items-baseline justify-between gap-x-4">
              <span className="min-w-0 font-medium [overflow-wrap:anywhere] text-ink underline-offset-4 group-hover:underline">
                {member.name}
                <span className="sr-only">, {TEAM_NOW_COPY.open}</span>
              </span>
              <LastActive member={member} now={now} />
            </span>
            <span className="block text-subtle">
              {ROLE_LABELS[member.role]}
              {member.mfaEnabled ? null : (
                <span className="text-ink">, {TEAM_NOW_COPY.noMfa.toLowerCase()}</span>
              )}
            </span>
            <span className="block text-subtle">{doneText(member.today)}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
