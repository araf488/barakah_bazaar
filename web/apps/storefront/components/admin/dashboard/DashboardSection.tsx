import { type ReactNode, Suspense } from 'react';

import type { Loaded } from '../../../lib/admin/orders/api';
import { DashboardCard } from './DashboardCard';
import { SectionError } from './SectionError';
import { SectionSkeleton } from './SectionSkeleton';

interface SectionBodyProps<T> {
  /** What could not be loaded, as the error says it: "the delivery slots". */
  what: string;
  /** This page's address, period included, for the error's link to draw it again. */
  retryHref: string;
  load: () => Promise<Loaded<T>>;
  children: (data: T) => ReactNode;
}

async function SectionBody<T>({ what, retryHref, load, children }: SectionBodyProps<T>) {
  const result = await load();
  return result.ok ? children(result.data) : <SectionError what={what} retryHref={retryHref} />;
}

/**
 * One dashboard card. Its title is drawn at once and its data streams in behind a skeleton, so a
 * slow card holds up no other, and one that fails shows its own error and leaves the rest alone.
 */
export function DashboardSection<T>({
  title,
  skeletonRows,
  ...body
}: SectionBodyProps<T> & { title: string; skeletonRows: number }) {
  return (
    <DashboardCard title={title}>
      <Suspense fallback={<SectionSkeleton rows={skeletonRows} />}>
        <SectionBody {...body} />
      </Suspense>
    </DashboardCard>
  );
}
