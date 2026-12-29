import { Search } from 'lucide-react';
import Link from 'next/link';

import { PRIMARY_LINK, QUIET_BUTTON } from './fields';

const COPY = { submit: 'Search', clear: 'Clear' } as const;

/** A list's search, as an address. `keep` is the filter that stays while searching. */
export function SearchForm({
  id,
  path,
  label,
  hint,
  value,
  maxLength,
  keep,
  clearHref,
}: {
  id: string;
  path: string;
  label: string;
  hint: string;
  value: string | undefined;
  maxLength: number;
  keep: { name: string; value: string | undefined };
  /** The list without the search. */
  clearHref: string;
}) {
  return (
    <form action={path} method="get" role="search" className="flex flex-wrap items-end gap-2">
      {keep.value ? <input type="hidden" name={keep.name} value={keep.value} /> : null}
      <div className="min-w-0 flex-1 basis-64">
        <label htmlFor={id} className="mb-1.5 block text-sm font-semibold text-ink">
          {label}
        </label>
        <input
          id={id}
          name="search"
          type="search"
          defaultValue={value ?? ''}
          maxLength={maxLength}
          aria-describedby={`${id}-hint`}
          className="min-h-11 w-full rounded-xl border border-border bg-white px-4 text-base text-ink focus:border-brand focus:outline-2 focus:outline-offset-0 focus:outline-brand/30"
        />
      </div>
      <button type="submit" className={PRIMARY_LINK}>
        <Search aria-hidden="true" size={16} />
        {COPY.submit}
      </button>
      {value ? (
        <Link href={clearHref} className={QUIET_BUTTON}>
          {COPY.clear}
        </Link>
      ) : null}
      <p id={`${id}-hint`} className="w-full text-xs text-subtle">
        {hint}
      </p>
    </form>
  );
}
