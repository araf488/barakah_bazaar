import { SECTION_COPY } from '../../../lib/admin/dashboard/copy';

/** A card's place while its data loads: as many rows as it usually has, so little moves after. */
export function SectionSkeleton({ rows }: { rows: number }) {
  return (
    <div>
      <p className="sr-only">{SECTION_COPY.loading}</p>
      <div aria-hidden="true" className="space-y-2">
        {Array.from({ length: rows }, (_, row) => (
          <div key={row} className="h-11 rounded-xl bg-warm motion-safe:animate-pulse" />
        ))}
      </div>
    </div>
  );
}
