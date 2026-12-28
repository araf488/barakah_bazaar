import type { StaffReport } from '../../../lib/admin/dashboard/api';
import { RANGE_COPY, SPEED_COPY } from '../../../lib/admin/dashboard/copy';
import { formatDuration } from '../../../lib/admin/dashboard/format';
import { fill } from '../../../lib/admin/plural';

const NUMBER = 'py-2 ps-4 text-end tabular-nums';

function Wait({ label, minutes }: { label: string; minutes: number | null }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-4">
      <dt className="text-sm text-subtle">{label}</dt>
      <dd className="font-display text-xl font-semibold text-ink">
        {minutes === null ? SPEED_COPY.none : formatDuration(minutes)}
      </dd>
    </div>
  );
}

/** How long orders waited for staff, and who moved them. */
export function OrderSpeedCard({ report: { speed, period } }: { report: StaffReport }) {
  const { current, during } = RANGE_COPY[period.range];
  if (speed.perStaff.length === 0) {
    return <p className="text-sm text-subtle">{fill(SPEED_COPY.empty, { during })}</p>;
  }
  return (
    <>
      <dl className="space-y-2">
        <Wait label={SPEED_COPY.confirm} minutes={speed.confirmMinutes} />
        <Wait label={SPEED_COPY.dispatch} minutes={speed.dispatchMinutes} />
      </dl>
      <p className="mt-2 text-sm text-subtle">{fill(SPEED_COPY.caption, { period: current })}</p>
      <table className="mt-3 w-full border-t border-border text-sm">
        <caption className="sr-only">{SPEED_COPY.table}</caption>
        <thead>
          <tr className="text-subtle">
            <th scope="col" className="py-2 text-start font-medium">
              {SPEED_COPY.person}
            </th>
            <th scope="col" className={`${NUMBER} font-medium`}>
              {SPEED_COPY.confirmed}
            </th>
            <th scope="col" className={`${NUMBER} font-medium`}>
              {SPEED_COPY.dispatched}
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {speed.perStaff.map((person) => (
            <tr key={person.id} className="text-ink">
              <th scope="row" className="py-2 text-start font-medium [overflow-wrap:anywhere]">
                {person.name}
              </th>
              <td className={NUMBER}>{person.confirmed}</td>
              <td className={NUMBER}>{person.dispatched}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
