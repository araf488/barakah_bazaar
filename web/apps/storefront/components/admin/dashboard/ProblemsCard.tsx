import { ChevronRight, CircleCheck } from 'lucide-react';
import Link from 'next/link';

import type { Problems } from '../../../lib/admin/dashboard/api';
import { PROBLEM_LABELS, PROBLEMS_COPY } from '../../../lib/admin/dashboard/copy';
import { type ProblemRow, problemRows } from '../../../lib/admin/dashboard/problems';
import { countLabel } from '../../../lib/admin/plural';
import type { StaffRole } from '../../../lib/admin/roles';

function RowText({ row }: { row: ProblemRow }) {
  return (
    <span className="min-w-0 flex-1 text-sm text-ink">
      <strong className="font-semibold tabular-nums">{row.count}</strong>{' '}
      {countLabel(PROBLEM_LABELS[row.key], row.count)}
    </span>
  );
}

/** What is stuck, one line each, opening the page where it is handled when the role has it. */
export function ProblemsCard({ problems, role }: { problems: Problems; role: StaffRole }) {
  const rows = problemRows(problems, role);
  if (rows.length === 0) {
    return (
      <p className="flex items-center gap-2 text-sm text-ink">
        <CircleCheck aria-hidden="true" size={18} className="shrink-0 text-green-700" />
        {PROBLEMS_COPY.clear}
      </p>
    );
  }
  return (
    <ul className="-my-2 divide-y divide-border">
      {rows.map((row) => (
        <li key={row.key}>
          {row.href ? (
            <Link
              href={row.href}
              className="flex min-h-11 items-center gap-3 py-2 underline-offset-4 hover:underline"
            >
              <RowText row={row} />
              <ChevronRight aria-hidden="true" size={16} className="shrink-0 text-subtle" />
            </Link>
          ) : (
            <p className="flex min-h-11 items-center py-2">
              <RowText row={row} />
            </p>
          )}
        </li>
      ))}
    </ul>
  );
}
