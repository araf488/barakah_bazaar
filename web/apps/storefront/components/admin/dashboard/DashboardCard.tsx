import { type ReactNode, useId } from 'react';

/** The white, titled box every part of the dashboard sits in. */
export function DashboardCard({ title, children }: { title: string; children: ReactNode }) {
  const titleId = useId();
  return (
    <section
      aria-labelledby={titleId}
      className="min-w-0 rounded-2xl border border-border bg-white p-4 sm:p-5"
    >
      <h3 id={titleId} className="mb-3 font-display text-lg font-semibold text-ink">
        {title}
      </h3>
      {children}
    </section>
  );
}
