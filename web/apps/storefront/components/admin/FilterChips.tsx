import Link from 'next/link';

export interface FilterChip {
  label: string;
  href: string;
  current: boolean;
}

/** Ways to narrow a list, one at a time, the current one marked. */
export function FilterChips({ label, chips }: { label: string; chips: readonly FilterChip[] }) {
  return (
    <nav aria-label={label}>
      <ul className="flex flex-wrap gap-2">
        {chips.map((chip) => (
          <li key={chip.label}>
            <Link
              href={chip.href}
              aria-current={chip.current ? 'page' : undefined}
              className={`inline-flex min-h-11 items-center rounded-full border px-4 text-sm font-semibold transition-colors ${
                chip.current
                  ? 'border-brand bg-brand text-white'
                  : 'border-border bg-white text-ink hover:border-brand hover:text-brand'
              }`}
            >
              {chip.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
