import type { ReactNode } from 'react';

interface OverviewHeadingProps {
  id: string;
  title: string;
  caption: string;
  /** What the reader can set for the whole tab, such as the period. */
  children?: ReactNode;
}

/** The title of the open tab, with what it covers, beside the controls that belong to it. */
export function OverviewHeading({ id, title, caption, children }: OverviewHeadingProps) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
      <div className="min-w-0">
        <h2 id={id} className="font-display text-xl font-semibold text-ink">
          {title}
        </h2>
        <p className="text-sm text-subtle">{caption}</p>
      </div>
      {children}
    </div>
  );
}
