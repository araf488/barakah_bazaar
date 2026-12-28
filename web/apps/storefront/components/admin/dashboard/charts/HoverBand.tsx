import type { ReactNode } from 'react';

interface HoverBandProps {
  index: number;
  count: number;
  children: ReactNode;
}

const FULL = 100;

/**
 * One step's full-height strip of the plot. Pointing at it shows its numbers, on whichever side
 * has room, with a line through its middle. CSS alone, so no chart ships any script.
 */
export function HoverBand({ index, count, children }: HoverBandProps) {
  const side = index < count / 2 ? 'start-1/2 ms-2' : 'end-1/2 me-2';
  return (
    <div
      className="group absolute inset-y-0"
      style={{ left: `${(index / count) * FULL}%`, width: `${FULL / count}%` }}
    >
      <span className="absolute inset-y-0 start-1/2 hidden border-s border-subtle group-hover:block" />
      <div
        className={`pointer-events-none absolute top-0 z-10 hidden w-max rounded-lg border border-border bg-white px-2.5 py-1.5 text-xs text-ink shadow-sm group-hover:block ${side}`}
      >
        {children}
      </div>
    </div>
  );
}
