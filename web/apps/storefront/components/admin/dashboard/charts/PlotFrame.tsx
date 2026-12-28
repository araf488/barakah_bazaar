import type { ReactNode } from 'react';

import { heightOf } from './scale';

interface PlotFrameProps {
  /** From zero up; the last is the top of the plot. */
  ticks: readonly number[];
  formatTick: (value: number) => string;
  /** Labels under the plot, each centred on its position in percent. */
  labels: readonly { key: string; at: number; text: string }[];
  children: ReactNode;
}

/** On a phone every second label goes once there are more than this. */
const ROOMY_LABELS = 4;

/**
 * The axes around a plot: hairlines and values up the side, labels along the bottom. Hidden from
 * screen readers whole, since the table under each chart says the same in order.
 */
export function PlotFrame({ ticks, formatTick, labels, children }: PlotFrameProps) {
  const top = ticks.at(-1) ?? 0;
  return (
    <div aria-hidden="true" className="grid grid-cols-[2.75rem_minmax(0,1fr)] text-xs text-subtle">
      <div className="relative h-48 sm:h-56">
        {ticks.map((tick) => (
          <span
            key={tick}
            className="absolute end-2 translate-y-1/2 leading-none tabular-nums"
            style={{ bottom: `${heightOf(tick, top)}%` }}
          >
            {formatTick(tick)}
          </span>
        ))}
      </div>
      <div className="relative h-48 sm:h-56">
        {ticks.map((tick) => (
          <span
            key={tick}
            className="absolute inset-x-0 border-t border-border"
            style={{ bottom: `${heightOf(tick, top)}%` }}
          />
        ))}
        {children}
      </div>
      <div className="relative col-start-2 mt-2 h-4">
        {labels.map(({ key, at, text }, index) => (
          <span
            key={key}
            className={`absolute -translate-x-1/2 whitespace-nowrap ${labels.length > ROOMY_LABELS && index % 2 === 1 ? 'hidden sm:block' : ''}`}
            style={{ left: `${at}%` }}
          >
            {text}
          </span>
        ))}
      </div>
    </div>
  );
}
