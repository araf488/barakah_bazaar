import type { ReactNode } from 'react';

/** Two thirds for the main cards and a third for the side ones, stacked on narrower screens. */
export function MainAndSide({ main, side }: { main: ReactNode; side: ReactNode }) {
  return (
    <div className="grid items-start gap-4 xl:grid-cols-3">
      <div className="min-w-0 space-y-4 xl:col-span-2">{main}</div>
      <div className="grid min-w-0 items-start gap-4 md:grid-cols-2 xl:grid-cols-1">{side}</div>
    </div>
  );
}
