import { ChevronLeft } from 'lucide-react';
import Link from 'next/link';

import type { Hub } from '../../../lib/admin/stock/api';
import { HUB_COPY, HUBS_COPY } from '../../../lib/admin/stock/hubCopy';
import { HUBS_PATH, stockHref } from '../../../lib/admin/stock/query';
import { HubForm } from './HubForm';
import { HubStatus } from './HubStatus';
import { Pill } from './parts';

const PAGE = 'mx-auto max-w-3xl space-y-6 px-4 py-8 sm:px-6 lg:px-8';

function Back() {
  return (
    <Link
      href={HUBS_PATH}
      className="-ml-1 inline-flex min-h-11 items-center gap-1 text-sm font-medium text-subtle underline-offset-4 hover:text-brand hover:underline"
    >
      <ChevronLeft aria-hidden="true" size={16} />
      {HUB_COPY.back}
    </Link>
  );
}

/** One hub: its details to edit, and closing it or opening it again. */
export function HubView({ hub }: { hub: Hub }) {
  return (
    <div className={PAGE}>
      <div className="space-y-3">
        <Back />
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="min-w-0 font-display text-3xl font-semibold break-words text-ink">
            {hub.nameEn}
          </h1>
          <Pill tone={hub.isActive ? 'good' : 'quiet'}>
            {hub.isActive ? HUBS_COPY.open : HUBS_COPY.closed}
          </Pill>
        </div>
        <Link
          href={stockHref({ page: 1, hub: hub.id })}
          className="inline-flex min-h-11 items-center text-sm font-semibold text-brand underline underline-offset-4"
        >
          {HUB_COPY.seeStock}
        </Link>
      </div>
      <HubForm hub={hub} />
      <HubStatus hub={hub} />
    </div>
  );
}

/** A blank hub form. */
export function NewHubView() {
  return (
    <div className={PAGE}>
      <div className="space-y-3">
        <Back />
        <h1 className="font-display text-3xl font-semibold text-ink">{HUB_COPY.newTitle}</h1>
        <p className="text-sm text-subtle">{HUB_COPY.newIntro}</p>
      </div>
      <HubForm />
    </div>
  );
}
