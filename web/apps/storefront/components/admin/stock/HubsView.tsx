import { formatCount } from '@barakah/ui';
import { Plus } from 'lucide-react';
import Link from 'next/link';

import type { Loaded } from '../../../lib/admin/orders/api';
import { countLabel, fill } from '../../../lib/admin/plural';
import type { Hub } from '../../../lib/admin/stock/api';
import { HUB_STORAGE_LABELS, HUBS_COPY } from '../../../lib/admin/stock/hubCopy';
import { hubPath, HUBS_PATH, NEW_HUB_PATH } from '../../../lib/admin/stock/query';
import { EmptyList, LoadFailed, Pill } from './parts';
import { StockTabs } from './StockTabs';

const addressText = ({ addressLine, area, unit, district, postCode }: Hub): string =>
  [addressLine, area, unit, district, postCode].filter(Boolean).join(', ');

/** How far it delivers. Without a place on the map there is nothing to measure from. */
const radiusText = ({ serviceRadiusKm, latitude, longitude }: Hub): string => {
  if (serviceRadiusKm === null) {
    return HUBS_COPY.noRadius;
  }
  const isMeasured = latitude !== null && longitude !== null;
  return fill(isMeasured ? HUBS_COPY.radius : HUBS_COPY.radiusUnused, {
    km: formatCount(serviceRadiusKm),
  });
};

function HubRow({ hub }: { hub: Hub }) {
  return (
    <li>
      <Link
        href={hubPath(hub.id)}
        className="block space-y-1 rounded-xl border border-border bg-white px-4 py-3 transition-colors hover:border-brand"
      >
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="min-w-0 text-sm font-semibold break-words text-ink">{hub.nameEn}</span>
          <span className="font-mono text-xs break-all text-subtle">{hub.code}</span>
          {hub.isActive ? null : <Pill tone="quiet">{HUBS_COPY.closed}</Pill>}
        </span>
        <span className="block text-sm break-words text-ink">{addressText(hub)}</span>
        <span className="block text-xs text-subtle">
          {fill(HUBS_COPY.stores, {
            storage: hub.storageTypes.map((type) => HUB_STORAGE_LABELS[type]).join(', '),
          })}
        </span>
        <span className="block text-xs text-subtle">{radiusText(hub)}</span>
      </Link>
    </li>
  );
}

function Results({ result }: { result: Loaded<Hub[]> }) {
  if (!result.ok) {
    return <LoadFailed message={HUBS_COPY.loadError} retryHref={HUBS_PATH} />;
  }
  if (result.data.length === 0) {
    return <EmptyList message={HUBS_COPY.empty} />;
  }
  const openFirst = [
    ...result.data.filter((hub) => hub.isActive),
    ...result.data.filter((hub) => !hub.isActive),
  ];
  return (
    <ul className="space-y-1.5">
      {openFirst.map((hub) => (
        <HubRow key={hub.id} hub={hub} />
      ))}
    </ul>
  );
}

/** Every hub, the open ones first. */
export function HubsView({ result }: { result: Loaded<Hub[]> }) {
  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-baseline gap-x-3">
          <h1 className="font-display text-3xl font-semibold text-ink">{HUBS_COPY.title}</h1>
          {result.ok ? (
            <p className="text-sm text-subtle">{countLabel(HUBS_COPY.count, result.data.length)}</p>
          ) : null}
        </div>
        <Link
          href={NEW_HUB_PATH}
          className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl bg-brand px-5 text-sm font-semibold text-white transition hover:bg-brand-light"
        >
          <Plus aria-hidden="true" size={16} />
          {HUBS_COPY.add}
        </Link>
      </div>
      <StockTabs current="hubs" />
      <Results result={result} />
    </div>
  );
}
