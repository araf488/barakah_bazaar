import type { ReactNode } from 'react';

import { BackLink } from '../AccountParts';

// What the zone pages and the slot pages both draw.

/** A fieldset of a delivery form. */
export const FIELDSET = 'grid gap-4 rounded-xl border border-border bg-white p-4 sm:grid-cols-2';
export const LEGEND = 'px-1 text-sm font-semibold text-ink';
export const WIDE = 'sm:col-span-2';

/** A list page: its title and count, the way to add one, its tabs and what the list is for. */
export function ListPage({
  title,
  count,
  add,
  tabs,
  intro,
  children,
}: {
  title: string;
  count: string | null;
  add: ReactNode;
  tabs: ReactNode;
  intro: string;
  children: ReactNode;
}) {
  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-baseline gap-x-3">
          <h1 className="font-display text-3xl font-semibold text-ink">{title}</h1>
          {count ? <p className="text-sm text-subtle">{count}</p> : null}
        </div>
        {add}
      </div>
      {tabs}
      <p className="max-w-prose text-sm text-subtle">{intro}</p>
      {children}
    </div>
  );
}

/** One zone's or slot's page, or the blank form for a new one: the way back, then its title. */
export function RecordPage({
  back,
  title,
  pills,
  intro,
  children,
}: {
  back: { href: string; label: string };
  title: string;
  pills?: ReactNode;
  intro?: string | undefined;
  children: ReactNode;
}) {
  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <div className="space-y-3">
        <BackLink {...back} />
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="min-w-0 font-display text-3xl font-semibold break-words text-ink">
            {title}
          </h1>
          {pills}
        </div>
        {intro ? <p className="text-sm text-subtle">{intro}</p> : null}
      </div>
      {children}
    </div>
  );
}

/** A page whose record or form could not be read. */
export function LoadError({ message }: { message: string }) {
  return (
    <p role="alert" className="mx-auto max-w-6xl px-4 py-16 text-center text-sm text-ink">
      {message}
    </p>
  );
}
