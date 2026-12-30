import { formatCount } from '@barakah/ui';

import { formatPercent } from '../../../../lib/admin/dashboard/format';
import { CHART_COLOURS, type ChartColourName } from './colours';

export interface DonutPart {
  key: string;
  label: string;
  value: number;
  colour: ChartColourName;
}

interface DonutProps {
  /** In the order they go round, from the top. */
  parts: readonly DonutPart[];
  /** What the total in the middle counts: "orders". */
  unit: string;
}

const FULL = 100;
/** White between two parts, in percent of the ring. */
const GAP = 1;
/** The least of a part that still shows. */
const SLIVER = 0.75;

interface Arc extends DonutPart {
  start: number;
  length: number;
}

/** Where each part starts and how long it is, in percent of the ring. Empty parts are left out. */
const arcsOf = (parts: readonly DonutPart[], total: number): Arc[] => {
  const drawn = parts.filter((part) => part.value > 0);
  const gap = drawn.length > 1 ? GAP : 0;
  let before = 0;
  return drawn.map((part) => {
    const start = (before / total) * FULL;
    before += part.value;
    return { ...part, start, length: Math.max((part.value / total) * FULL - gap, SLIVER) };
  });
};

/** One whole as a ring of its parts, the total in the middle and every part's numbers beside it. */
export function Donut({ parts, unit }: DonutProps) {
  const total = parts.reduce((sum, part) => sum + part.value, 0);
  return (
    <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-5">
      <div className="relative size-40 shrink-0">
        <svg aria-hidden="true" viewBox="0 0 100 100" className="size-full -rotate-90">
          {arcsOf(parts, total).map((arc) => (
            <circle
              key={arc.key}
              data-mark="arc"
              cx="50"
              cy="50"
              r="41"
              pathLength={FULL}
              strokeWidth="16"
              strokeDasharray={`${arc.length} ${FULL - arc.length}`}
              strokeDashoffset={-arc.start}
              className={`fill-none ${CHART_COLOURS[arc.colour].stroke}`}
            />
          ))}
        </svg>
        <p className="absolute inset-0 flex flex-col items-center justify-center text-sm text-subtle">
          <span className="font-display text-2xl font-semibold text-ink">{formatCount(total)}</span>{' '}
          {unit}
        </p>
      </div>
      <ul className="min-w-44 flex-1 space-y-2 text-sm text-ink">
        {parts.map((part) => (
          <li key={part.key} className="flex items-baseline gap-2.5">
            <span
              aria-hidden="true"
              className={`size-2.5 shrink-0 rounded-sm ${CHART_COLOURS[part.colour].fill}`}
            />
            <span className="min-w-0 flex-1 break-words">{part.label}</span>
            <span className="font-semibold tabular-nums">{formatCount(part.value)}</span>
            <span className="w-12 text-end text-subtle tabular-nums">
              {formatPercent(total === 0 ? 0 : (part.value / total) * FULL)}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
