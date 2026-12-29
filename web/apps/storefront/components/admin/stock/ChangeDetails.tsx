import type { ReactNode } from 'react';

import { PRODUCT_STOCK_COPY } from '../../../lib/admin/stock/copy';

/** A value with "Change" beside it, or a named step on its own, opening its form underneath. */
export function ChangeDetails({
  value,
  action = PRODUCT_STOCK_COPY.change,
  label,
  children,
}: {
  value?: string | undefined;
  action?: string | undefined;
  /** What the step is about, for a reader who hears it out of place. */
  label: string;
  children: ReactNode;
}) {
  return (
    <details>
      <summary
        aria-label={label}
        className="flex min-h-11 cursor-pointer list-none flex-wrap items-center gap-x-3 text-sm [&::-webkit-details-marker]:hidden"
      >
        {value ? <span className="text-subtle">{value}</span> : null}
        <span className="font-semibold text-brand underline-offset-4 hover:underline">
          {action}
        </span>
      </summary>
      <div className="pt-2 pb-3">{children}</div>
    </details>
  );
}
